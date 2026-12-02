// Per-term course context.
//
// One Course can be assigned to the same faculty in several academic terms
// (e.g. SE-301 in Fall 2022 and Fall 2025). Each CourseAssignment holds that
// term's student roster, and each assessment stores its academicTerm.
//
// The frontend sends the term being viewed in the `X-Academic-Term` header
// (or `?term=`). These helpers turn that into the right assignment.

const mongoose = require('mongoose');
const CourseAssignment = require('../models/courseAssignmentModel');
const { Course } = require('../models/academicModels');
require('../models/academicTermModel'); // registers the model used by populate()

const SEASON_ORDER = { Spring: 1, Summer: 2, Fall: 3 };

const getRequestedTermId = (req) => {
    const value = req.get?.('x-academic-term') || req.query?.term || '';
    return mongoose.Types.ObjectId.isValid(value) ? String(value) : null;
};

// Newest term first (by year, then season, then creation time).
const termRank = (assignment) => {
    const term = assignment.academicTerm || {};
    return [
        Number(term.year) || 0,
        SEASON_ORDER[term.season] || 0,
        new Date(assignment.createdAt || 0).getTime()
    ];
};

const compareNewestFirst = (a, b) => {
    const ra = termRank(a);
    const rb = termRank(b);
    for (let i = 0; i < ra.length; i++) {
        if (ra[i] !== rb[i]) return rb[i] - ra[i];
    }
    return 0;
};

const termIdOf = (assignment) =>
    String(assignment?.academicTerm?._id || assignment?.academicTerm || '');

// Puts the requested term's assignments first, then newest term first.
const sortAssignmentsForRequest = (assignments, req) => {
    const termId = getRequestedTermId(req);
    return [...assignments].sort((a, b) => {
        if (termId) {
            const am = termIdOf(a) === termId ? 0 : 1;
            const bm = termIdOf(b) === termId ? 0 : 1;
            if (am !== bm) return am - bm;
        }
        return compareNewestFirst(a, b);
    });
};

// The logged-in faculty's assignment of this course for the requested term
// (falls back to the newest term). Returns null if the course isn't theirs.
const resolveAssignment = async (req, courseId, { populateStudents = false } = {}) => {
    if (!mongoose.Types.ObjectId.isValid(courseId)) return null;

    let query = CourseAssignment.find({
        faculty: req.user._id,
        course: courseId
    }).populate('academicTerm', 'name season year');

    if (populateStudents) {
        query = query.populate('students', 'name regNo batch');
    }

    const assignments = await query;
    if (!assignments.length) return null;

    return sortAssignmentsForRequest(assignments, req)[0];
};

// Filter for assessments belonging to an assignment's term.
const assessmentFilter = (assignment) => ({
    course: assignment.course,
    academicTerm: assignment.academicTerm?._id || assignment.academicTerm
});

const rosterIds = (assignment) =>
    (assignment?.students || []).map(s => String(s?._id || s));

// Keeps Course.students as the union of every term's roster, so admin pages
// and "is this student enrolled anywhere" checks keep working.
const syncCourseStudents = async (courseId) => {
    const assignments = await CourseAssignment.find({ course: courseId }).select('students');
    const union = [...new Set(
        assignments.flatMap(a => (a.students || []).map(String))
    )];
    await Course.updateOne({ _id: courseId }, { $set: { students: union } });
};

module.exports = {
    getRequestedTermId,
    sortAssignmentsForRequest,
    resolveAssignment,
    assessmentFilter,
    rosterIds,
    syncCourseStudents,
    compareNewestFirst
};
