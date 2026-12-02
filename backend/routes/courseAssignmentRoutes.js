const express = require('express');
const router = express.Router();

const { protect, admin } = require('../middleware/authMiddleware');
const { sortAssignmentsForRequest } = require('../utils/termContext');

const {
    createAssignment,
    getAssignments,
    updateAssignment,
    deleteAssignment
} = require('../controllers/courseAssignmentController');

// ADMIN ONLY
router.route('/')
    .post(protect, admin, createAssignment)
    .get(protect, admin, getAssignments);

// Lightweight summary for dashboard (no nested populate — just ID counts)
router.get('/my/summary', protect, async (req, res) => {
    try {
        const CourseAssignment = require('../models/courseAssignmentModel');
        const assignments = await CourseAssignment.find({ faculty: req.user._id })
            .populate('course', 'name code clos')
            .populate('faculty', 'name department')
            .populate('academicTerm', 'name season year')
            .lean();

        const result = sortAssignmentsForRequest(assignments, req).map(a => ({
            _id: a._id,
            faculty: a.faculty,
            academicTerm: a.academicTerm,
            course: {
                _id: a.course._id,
                name: a.course.name,
                code: a.course.code,
                // students of THIS term only
                studentsCount: a.students?.length || 0,
                closCount: a.course.clos?.length || 0,
            }
        }));
        res.json(result);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

// faculty view their assigned courses (full populate — used by CourseView, MarksEntry, AssessmentCreation)
router.get('/my', protect, async (req, res) => {
    try {
        const CourseAssignment = require('../models/courseAssignmentModel');

        const assignments = await CourseAssignment.find({
            faculty: req.user._id
        })
            .populate({
                path: 'course',
                select: '-students',
                populate: [
                    {
                        path: 'clos',
                        select: 'code description plo',
                        populate: {
                            path: 'plo',
                            select: 'code title description'
                        }
                    }
                ]
            })
            .populate('students', 'name regNo batch')
            .populate('faculty', 'name email department')
            .populate('academicTerm', 'name season year')
            .lean();

        // Each assignment exposes ITS term's roster as course.students, and the
        // term being viewed (X-Academic-Term) comes first, so pages that look
        // up "the assignment for this course" get the right term.
        const result = sortAssignmentsForRequest(assignments, req).map(a => ({
            ...a,
            course: { ...a.course, students: a.students || [] }
        }));

        res.json(result);
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
});

router.route('/:id')
    .put(protect, admin, updateAssignment)
    .delete(protect, admin, deleteAssignment);

module.exports = router;