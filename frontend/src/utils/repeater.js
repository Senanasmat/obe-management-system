// Repeater detection for a course roster.
// A course has no batch of its own, so its "main" batch is the batch most of
// its enrolled students belong to. Students from any other batch are repeaters.

const normalizeBatch = batch => String(batch ?? '').trim();

export const getMainBatch = (students = []) => {
    const counts = new Map();

    students.forEach(student => {
        const batch = normalizeBatch(student?.batch);
        if (batch) counts.set(batch, (counts.get(batch) || 0) + 1);
    });

    let main = '';
    let best = 0;
    counts.forEach((count, batch) => {
        if (count > best) {
            best = count;
            main = batch;
        }
    });

    return main;
};

export const isRepeater = (student, mainBatch) => {
    const batch = normalizeBatch(student?.batch);
    return Boolean(mainBatch && batch && batch !== mainBatch);
};

// "Ali Khan" or "Ali Khan (Repeater)"
export const studentDisplayName = (student, mainBatch, name = student?.name) =>
    isRepeater(student, mainBatch)
        ? `${name || ''} (Repeater)`
        : (name || '');
