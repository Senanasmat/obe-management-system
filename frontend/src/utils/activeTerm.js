// Remembers which academic term the faculty member is working in.
// A course can be assigned in several terms (e.g. Fall 2022 and Fall 2025);
// opening a course card from a term saves that term here, and every API
// request sends it as the `X-Academic-Term` header so the backend returns
// that term's students, activities, marks and reports.

const KEY = 'activeAcademicTerm';

export const getActiveTerm = () => {
    try {
        return localStorage.getItem(KEY) || '';
    } catch {
        return '';
    }
};

export const setActiveTerm = (termId) => {
    try {
        if (termId) localStorage.setItem(KEY, String(termId));
        else localStorage.removeItem(KEY);
    } catch {
        // storage unavailable — ignore
    }
};

// Term id of a course assignment (populated or not)
export const termIdOf = (assignment) =>
    String(assignment?.academicTerm?._id || assignment?.academicTerm || '');
