const CourseAssignment = require('../models/courseAssignmentModel');
const { Course } = require('../models/academicModels');
const { ALL_MODELS } = require('../models/assessmentModel');
const { syncCourseStudents } = require('../utils/termContext');

// CREATE ASSIGNMENT
// `faculty` may be a single id or an array of ids. An array creates one
// assignment per faculty member, so the course is shared between them.
const createAssignment = async (req, res) => {
    try {
        const { faculty, course, academicTerm } = req.body;
        const facultyIds = [...new Set((Array.isArray(faculty) ? faculty : [faculty]).filter(Boolean).map(String))];

        if (!facultyIds.length || !course || !academicTerm) {
            return res.status(400).json({
                message: 'Faculty, course and academic term are required'
            });
        }

        const existing = await CourseAssignment.find({
            faculty: { $in: facultyIds },
            course,
            academicTerm
        }).populate('faculty', 'name');

        if (existing.length) {
            const names = existing.map(a => a.faculty?.name).filter(Boolean).join(', ');
            return res.status(400).json({
                message: `This course is already assigned for this academic term to: ${names || 'the selected faculty'}`
            });
        }

        // Prevent assigning same course to different faculty in same academic term
        const otherAssignment = await CourseAssignment.findOne({
            course,
            academicTerm,
            faculty: { $nin: facultyIds }
        }).populate('faculty', 'name');

        if (otherAssignment) {
            return res.status(400).json({
                message: `This course is already assigned to ${otherAssignment.faculty?.name} for this academic term. A course cannot be assigned to multiple faculty in the same academic term.`
            });
        }

        // First time this course is assigned: start with any students the
        // admin enrolled on the course beforehand. Later terms start empty.
        const hasEarlierTerm = await CourseAssignment.exists({ course });
        let initialStudents = [];

        if (!hasEarlierTerm) {
            const courseDoc = await Course.findById(course).select('students');
            initialStudents = courseDoc?.students || [];
        }

        const assignments = await CourseAssignment.insertMany(
            facultyIds.map(id => ({ faculty: id, course, academicTerm, students: initialStudents }))
        );

        const populated = await CourseAssignment.populate(assignments, [
            { path: 'faculty', select: 'name email' },
            { path: 'course', select: 'name code' },
            { path: 'academicTerm', select: 'name season year' }
        ]);

        res.status(201).json(Array.isArray(faculty) ? populated : populated[0]);

    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                message: 'This course is already assigned to this faculty for the selected academic term.'
            });
        }

        res.status(400).json({
            message: error.message
        });
    }
};

// GET ALL ASSIGNMENTS
const getAssignments = async (req, res) => {
    try {
        const assignments = await CourseAssignment.find({})
            .populate('faculty', 'name email')
            .populate('course', 'name code')
            .populate('academicTerm', 'name season year')
            .sort({ createdAt: -1 });

        res.json(assignments);

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};

// DELETE ASSIGNMENT
const deleteAssignment = async (req, res) => {
    try {
        const assignment = await CourseAssignment.findById(req.params.id);

        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' });
        }

        await assignment.deleteOne();
        await syncCourseStudents(assignment.course);

        res.json({ message: 'Assignment deleted successfully' });

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};

// UPDATE ASSIGNMENT
const updateAssignment = async (req, res) => {
    try {
        const { faculty, course, academicTerm } = req.body;

        const assignment = await CourseAssignment.findById(req.params.id);

        if (!assignment) {
            return res.status(404).json({
                message: 'Assignment not found'
            });
        }

        const exists = await CourseAssignment.findOne({
            faculty,
            course,
            academicTerm,
            _id: { $ne: req.params.id }
        });

        if (exists) {
            return res.status(400).json({
                message: 'This course is already assigned to this faculty for this academic term'
            });
        }

        // Prevent assigning same course to different faculty in same academic term
        const otherAssignment = await CourseAssignment.findOne({
            course,
            academicTerm,
            faculty: { $ne: faculty },
            _id: { $ne: req.params.id }
        }).populate('faculty', 'name');

        if (otherAssignment) {
            return res.status(400).json({
                message: `This course is already assigned to ${otherAssignment.faculty?.name} for this academic term. A course cannot be assigned to multiple faculty in the same academic term.`
            });
        }

        const oldCourse = String(assignment.course);
        const oldTerm = String(assignment.academicTerm);
        const courseChanged = String(course) !== oldCourse;
        const termChanged = String(academicTerm) !== oldTerm;

        assignment.faculty = faculty;
        assignment.course = course;
        assignment.academicTerm = academicTerm;

        // A roster belongs to one course; start fresh if the course changes.
        if (courseChanged) assignment.students = [];

        const updated = await assignment.save();

        // Term corrected on the same course: move that term's activities with it,
        // unless another assignment still uses the old term for this course.
        if (!courseChanged && termChanged) {
            const stillUsed = await CourseAssignment.exists({
                course: oldCourse,
                academicTerm: oldTerm
            });

            if (!stillUsed) {
                await Promise.all(ALL_MODELS.map(Model =>
                    Model.updateMany(
                        { course: oldCourse, academicTerm: oldTerm },
                        { $set: { academicTerm } }
                    )
                ));
            }
        }

        if (courseChanged) {
            await Promise.all([syncCourseStudents(oldCourse), syncCourseStudents(course)]);
        }

        const populated = await updated.populate([
            { path: 'faculty', select: 'name email' },
            { path: 'course', select: 'name code' },
            { path: 'academicTerm', select: 'name season year' }
        ]);

        res.json(populated);

    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                message: 'Duplicate assignment not allowed'
            });
        }

        res.status(500).json({
            message: error.message
        });
    }
};

module.exports = {
    createAssignment,
    getAssignments,
    updateAssignment,
    deleteAssignment
};