// One-time, idempotent migration to per-term course data.
//
// 1. Every CourseAssignment without its own `students` roster gets a copy of
//    the course's current students.
// 2. Every assessment without an `academicTerm` is attached to one of its
//    course's assignments: the most recent assignment created on or before
//    the assessment was created (else the earliest assignment).
//
// It only fills in missing fields, so running it again changes nothing.
// Runs automatically when the server starts; can also be run by hand:
//   node migrations/perTermCourseData.js

const mongoose = require('mongoose');
const CourseAssignment = require('../models/courseAssignmentModel');
const { Course } = require('../models/academicModels');
const { ALL_MODELS } = require('../models/assessmentModel');

const migratePerTermCourseData = async () => {
    let rosters = 0;
    let assessmentsLinked = 0;

    // 1. Rosters
    const withoutRoster = await CourseAssignment.find({ students: { $exists: false } })
        .select('course')
        .lean();

    for (const assignment of withoutRoster) {
        const course = await Course.findById(assignment.course).select('students').lean();
        await CourseAssignment.updateOne(
            { _id: assignment._id, students: { $exists: false } },
            { $set: { students: course?.students || [] } }
        );
        rosters++;
    }

    // 2. Assessments
    const assignmentsByCourse = new Map();

    for (const Model of ALL_MODELS) {
        const orphans = await Model.find({ academicTerm: { $exists: false } })
            .select('course createdAt')
            .lean();

        for (const assessment of orphans) {
            const key = String(assessment.course);

            if (!assignmentsByCourse.has(key)) {
                const list = await CourseAssignment.find({ course: assessment.course })
                    .select('academicTerm createdAt')
                    .sort({ createdAt: 1 })
                    .lean();
                assignmentsByCourse.set(key, list);
            }

            const list = assignmentsByCourse.get(key);
            if (!list.length) continue; // course never assigned; leave as is

            const created = new Date(assessment.createdAt || 0).getTime();
            const before = list.filter(a => new Date(a.createdAt).getTime() <= created);
            const target = before.length ? before[before.length - 1] : list[0];

            await Model.updateOne(
                { _id: assessment._id, academicTerm: { $exists: false } },
                { $set: { academicTerm: target.academicTerm } }
            );
            assessmentsLinked++;
        }
    }

    if (rosters || assessmentsLinked) {
        console.log(
            `✅ Per-term migration: ${rosters} assignment roster(s) created, ` +
            `${assessmentsLinked} activit(ies) linked to an academic term.`
        );
    }

    return { rosters, assessmentsLinked };
};

module.exports = migratePerTermCourseData;

// Allow running directly: node migrations/perTermCourseData.js
if (require.main === module) {
    require('dotenv').config();
    mongoose.connect(process.env.MONGO_URI)
        .then(migratePerTermCourseData)
        .then(result => {
            console.log('Done:', result);
            return mongoose.disconnect();
        })
        .catch(err => {
            console.error('Migration failed:', err.message);
            process.exit(1);
        });
}
