import { Fragment, useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
    Alert,
    Badge,
    Button,
    Card,
    Col,
    Form,
    Row,
    Table
} from 'react-bootstrap';
import { Pencil, Trash2, Check, X } from 'lucide-react';
import Swal from 'sweetalert2';
import api from '../../utils/api';
import LoadingSpinner from '../../components/LoadingSpinner';

const API = '/api/faculty';

const emptyMapping = {
    batch: '',
    academicTermId: '',
    ploId: '',
    learningType: 'Cognitive',
    level: '',
    emphasisLevel: ''
};

function CLOList() {
    const { courseId } = useParams();

    const [clos, setClos] = useState([]);
    const [plos, setPlos] = useState([]);
    const [terms, setTerms] = useState([]);
    const [mappings, setMappings] = useState([]);
    const [batches, setBatches] = useState([]);

    const [code, setCode] = useState('');
    const [description, setDescription] = useState('');

    const [expandedCloId, setExpandedCloId] = useState(null);
    const [mappingCloId, setMappingCloId] = useState(null);
    const [mappingForm, setMappingForm] = useState(emptyMapping);
    // null = adding a new mapping, otherwise the id of the mapping being edited
    const [editingMappingId, setEditingMappingId] = useState(null);

    const [editingCloId, setEditingCloId] = useState(null);
    const [editCode, setEditCode] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    const [loading, setLoading] = useState(true);
    const [savingClo, setSavingClo] = useState(false);
    const [savingMapping, setSavingMapping] = useState(false);

    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const loadData = useCallback(async () => {
        if (!courseId) {
            setError('Course ID is missing from the URL.');
            setLoading(false);
            return;
        }

        setLoading(true);
        setError('');

        try {
            const [coursesRes, plosRes, termsRes, mappingsRes] =
                await Promise.all([
                    api.get(`${API}/courses`),
                    api.get(`${API}/plos`),
                    api.get(`${API}/academic-terms`),
                    api.get(`${API}/courses/${courseId}/clo-mappings`)
                ]);

            const assignments = coursesRes.data || [];

            // Supports either populated course assignments or direct courses.
            const assignment = assignments.find((item) => {
                const assignedCourse = item.course || item;
                return String(assignedCourse?._id) === String(courseId);
            });

            const course = assignment?.course || assignment;

            if (!course?._id) {
                throw new Error(
                    'This course was not found in your assigned courses.'
                );
            }

            const courseClos = course.clos || [];
            const courseStudents = course.students || [];

            setClos(courseClos);
            setPlos(plosRes.data || []);
            setTerms(termsRes.data || []);
            setMappings(mappingsRes.data || []);

            // Batches come from the students already enrolled in this course.
            const uniqueBatches = [
                ...new Set(
                    courseStudents
                        .map((student) =>
                            typeof student.batch === 'string'
                                ? student.batch.trim()
                                : ''
                        )
                        .filter(Boolean)
                )
            ].sort();

            setBatches(uniqueBatches);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                'Unable to load CLO data.'
            );
        } finally {
            setLoading(false);
        }
    }, [courseId]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const handleCreateCLO = async (event) => {
        event.preventDefault();
        setError('');
        setSuccess('');

        if (!code.trim() || !description.trim()) {
            setError('Please enter both CLO code and description.');
            return;
        }

        setSavingClo(true);

        try {
            await api.post(`${API}/courses/${courseId}/clos`, {
                code: code.trim(),
                description: description.trim()
            });

            setCode('');
            setDescription('');
            setSuccess('CLO created successfully.');
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.message || 'Unable to create CLO.'
            );
        } finally {
            setSavingClo(false);
        }
    };

    const startEditCLO = (clo) => {
        setError('');
        setSuccess('');
        setEditingCloId(String(clo._id));
        setEditCode(clo.code || '');
        setEditDescription(clo.description || '');
    };

    const cancelEditCLO = () => {
        setEditingCloId(null);
        setEditCode('');
        setEditDescription('');
    };

    const handleUpdateCLO = async (cloId) => {
        setError('');
        setSuccess('');

        if (!editCode.trim() || !editDescription.trim()) {
            setError('Please enter both CLO code and description.');
            return;
        }

        setSavingEdit(true);

        try {
            await api.put(`${API}/courses/${courseId}/clos/${cloId}`, {
                code: editCode.trim(),
                description: editDescription.trim()
            });

            cancelEditCLO();
            setSuccess('CLO updated successfully.');
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.message || 'Unable to update CLO.'
            );
        } finally {
            setSavingEdit(false);
        }
    };

    const handleDeleteCLO = async (clo) => {
        setError('');
        setSuccess('');

        const confirm = await Swal.fire({
            icon: 'warning',
            title: `Delete ${clo.code}?`,
            text: 'This CLO will be removed from the course.',
            showCancelButton: true,
            confirmButtonText: 'Delete',
            confirmButtonColor: '#dc3545',
            cancelButtonText: 'Cancel'
        });

        if (!confirm.isConfirmed) return;

        try {
            await api.delete(`${API}/courses/${courseId}/clos/${clo._id}`);

            if (expandedCloId === String(clo._id)) setExpandedCloId(null);
            if (mappingCloId === String(clo._id)) setMappingCloId(null);

            setSuccess(`${clo.code} deleted successfully.`);
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.message || 'Unable to delete CLO.'
            );
        }
    };

    const openMappingForm = (cloId) => {
        setError('');
        setSuccess('');
        setEditingMappingId(null);
        setMappingCloId(cloId);
        setMappingForm({
            ...emptyMapping,
            batch: batches.length === 1 ? batches[0] : ''
        });
    };

    const openEditMapping = (cloId, mapping) => {
        setError('');
        setSuccess('');
        setEditingMappingId(String(mapping._id));
        setMappingCloId(cloId);
        setMappingForm({
            batch: mapping.batch || '',
            academicTermId: String(mapping.academicTerm?._id || mapping.academicTerm || ''),
            ploId: String(mapping.plo?._id || mapping.plo || ''),
            learningType: mapping.learningType || 'Cognitive',
            level: mapping.level || '',
            emphasisLevel: mapping.emphasisLevel || ''
        });
    };

    const closeMappingForm = () => {
        setMappingCloId(null);
        setEditingMappingId(null);
        setMappingForm(emptyMapping);
    };

    const handleDeleteMapping = async (cloCode, mapping) => {
        setError('');
        setSuccess('');

        const confirm = await Swal.fire({
            icon: 'warning',
            title: 'Delete this mapping?',
            text: `${cloCode} → ${mapping.plo?.code || 'PLO'} (${mapping.batch}) will be removed.`,
            showCancelButton: true,
            confirmButtonText: 'Delete',
            confirmButtonColor: '#dc3545',
            cancelButtonText: 'Cancel'
        });

        if (!confirm.isConfirmed) return;

        try {
            await api.delete(
                `${API}/courses/${courseId}/clo-mappings/${mapping._id}`
            );

            if (editingMappingId === String(mapping._id)) closeMappingForm();

            setSuccess('Mapping deleted successfully.');
            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.message || 'Unable to delete this mapping.'
            );
        }
    };

    const handleMappingChange = (field, value) => {
        setMappingForm((previous) => ({
            ...previous,
            [field]: value
        }));
    };

    const handleCreateMapping = async (event) => {
        event.preventDefault();
        setError('');
        setSuccess('');

        if (
            !mappingCloId ||
            !mappingForm.batch ||
            !mappingForm.academicTermId ||
            !mappingForm.ploId
        ) {
            setError(
                'Please select a batch, academic term, and PLO.'
            );
            return;
        }

        setSavingMapping(true);

        try {
            const payload = {
                cloId: mappingCloId,
                batch: mappingForm.batch,
                academicTermId: mappingForm.academicTermId,
                ploId: mappingForm.ploId,
                learningType: mappingForm.learningType,
                level: mappingForm.level,
                emphasisLevel: mappingForm.emphasisLevel
            };

            if (editingMappingId) {
                await api.put(
                    `${API}/courses/${courseId}/clo-mappings/${editingMappingId}`,
                    payload
                );
            } else {
                await api.post(
                    `${API}/courses/${courseId}/clo-mappings`,
                    payload
                );
            }

            const wasEditing = Boolean(editingMappingId);
            closeMappingForm();
            setSuccess(
                wasEditing
                    ? 'CLO mapping updated successfully.'
                    : 'CLO mapping added successfully.'
            );
            setExpandedCloId(mappingCloId);

            await loadData();
        } catch (err) {
            setError(
                err.response?.data?.message ||
                'Unable to save this mapping.'
            );
        } finally {
            setSavingMapping(false);
        }
    };

    const getCloId = (clo) => String(clo._id);

    const getCloMappings = (cloId) =>
        mappings.filter((mapping) => {
            const mappedCloId =
                mapping.clo?._id || mapping.clo;

            return String(mappedCloId) === String(cloId);
        });

    const getTermLabel = (term) => {
        if (!term) return 'Unknown term';

        return term.name ||
            `${term.season || ''} ${term.year || ''}`.trim();
    };

    if (loading) return <LoadingSpinner />;

    return (
        <div className="container-fluid py-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
                <div>
                    <h4 className="mb-1">Course Learning Outcomes</h4>
                    <p className="text-muted mb-0">
                        Showing {clos.length} CLO
                        {clos.length === 1 ? '' : 's'}.
                    </p>
                </div>
            </div>

            {error && (
                <Alert
                    variant="danger"
                    dismissible
                    onClose={() => setError('')}
                >
                    {error}
                </Alert>
            )}

            {success && (
                <Alert
                    variant="success"
                    dismissible
                    onClose={() => setSuccess('')}
                >
                    {success}
                </Alert>
            )}

            <Card className="mb-4">
                <Card.Header>
                    <strong>Add Course Learning Outcome</strong>
                </Card.Header>

                <Card.Body>
                    <Form onSubmit={handleCreateCLO}>
                        <Row className="g-3">
                            <Col md={3}>
                                <Form.Group>
                                    <Form.Label>CLO Code</Form.Label>
                                    <Form.Control
                                        value={code}
                                        onChange={(e) =>
                                            setCode(e.target.value)
                                        }
                                        placeholder="e.g. CLO1"
                                        required
                                    />
                                </Form.Group>
                            </Col>

                            <Col md={7}>
                                <Form.Group>
                                    <Form.Label>Description</Form.Label>
                                    <Form.Control
                                        value={description}
                                        onChange={(e) =>
                                            setDescription(e.target.value)
                                        }
                                        placeholder="Enter CLO description"
                                        required
                                    />
                                </Form.Group>
                            </Col>

                            <Col md={2} className="d-flex align-items-end">
                                <Button
                                    type="submit"
                                    variant="success"
                                    disabled={savingClo}
                                    className="w-100"
                                >
                                    {savingClo ? 'Saving...' : 'Add CLO'}
                                </Button>
                            </Col>
                        </Row>
                    </Form>
                </Card.Body>
            </Card>

            {clos.length === 0 ? (
                <Alert variant="info">
                    No CLOs have been added to this course yet.
                </Alert>
            ) : (
                <div className="table-responsive">
                    <Table bordered hover className="align-middle">
                        <thead>
                            <tr>
                                <th style={{ width: '55px' }}>#</th>
                                <th style={{ width: '170px' }}>Code</th>
                                <th>Description</th>
                                <th style={{ width: '110px' }}>Type</th>
                                <th style={{ width: '100px' }}>Active</th>
                                <th style={{ width: '75px' }}>Mappings</th>
                                <th style={{ width: '120px' }} className="text-center">Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {clos.map((clo, index) => {
                                const cloId = getCloId(clo);
                                const cloMappings = getCloMappings(cloId);
                                const isExpanded = expandedCloId === cloId;
                                const isEditing = editingCloId === cloId;

                                return (
                                    <Fragment key={cloId}>
                                        <tr>
                                            <td>{index + 1}</td>

                                            <td>
                                                {isEditing ? (
                                                    <Form.Control
                                                        size="sm"
                                                        value={editCode}
                                                        onChange={(e) => setEditCode(e.target.value)}
                                                        placeholder="e.g. CLO1"
                                                        disabled={savingEdit}
                                                        autoFocus
                                                    />
                                                ) : (
                                                    <strong>{clo.code}</strong>
                                                )}
                                                <div className="mt-1">
                                                    <Badge
                                                        bg={
                                                            cloMappings.length
                                                                ? 'success'
                                                                : 'warning'
                                                        }
                                                    >
                                                        {cloMappings.length
                                                            ? 'Mapped'
                                                            : 'Unmapped'}
                                                    </Badge>
                                                </div>
                                            </td>

                                            <td>
                                                {isEditing ? (
                                                    <Form.Control
                                                        as="textarea"
                                                        rows={2}
                                                        size="sm"
                                                        value={editDescription}
                                                        onChange={(e) => setEditDescription(e.target.value)}
                                                        placeholder="Enter CLO description"
                                                        disabled={savingEdit}
                                                    />
                                                ) : (
                                                    clo.description
                                                )}
                                            </td>
                                            <td>Custom</td>
                                            <td>
                                                <Badge bg="success">
                                                    Yes
                                                </Badge>
                                            </td>

                                            <td className="text-center">
                                                <Button
                                                    size="sm"
                                                    variant="outline-secondary"
                                                    onClick={() =>
                                                        setExpandedCloId(
                                                            isExpanded
                                                                ? null
                                                                : cloId
                                                        )
                                                    }
                                                    aria-expanded={isExpanded}
                                                    aria-label={
                                                        isExpanded
                                                            ? 'Hide mappings'
                                                            : 'Show mappings'
                                                    }
                                                >
                                                    {isExpanded ? '−' : '⌄'}
                                                </Button>
                                            </td>

                                            <td className="text-center">
                                                {isEditing ? (
                                                    <div className="d-flex gap-1 justify-content-center">
                                                        <Button
                                                            size="sm"
                                                            variant="success"
                                                            title="Save"
                                                            disabled={savingEdit}
                                                            onClick={() => handleUpdateCLO(cloId)}
                                                        >
                                                            <Check size={16} />
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-secondary"
                                                            title="Cancel"
                                                            disabled={savingEdit}
                                                            onClick={cancelEditCLO}
                                                        >
                                                            <X size={16} />
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <div className="d-flex gap-1 justify-content-center">
                                                        <Button
                                                            size="sm"
                                                            variant="outline-primary"
                                                            title="Edit CLO"
                                                            onClick={() => startEditCLO(clo)}
                                                        >
                                                            <Pencil size={16} />
                                                        </Button>
                                                        <Button
                                                            size="sm"
                                                            variant="outline-danger"
                                                            title="Delete CLO"
                                                            onClick={() => handleDeleteCLO(clo)}
                                                        >
                                                            <Trash2 size={16} />
                                                        </Button>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>

                                        {isExpanded && (
                                            <tr>
                                                <td colSpan={7}>
                                                    <div className="px-3 py-2">
                                                        <div className="d-flex justify-content-between align-items-center mb-2">
                                                            <h5 className="mb-0">
                                                                {clo.code} Mapping
                                                            </h5>

                                                            <Button
                                                                variant="outline-success"
                                                                onClick={() =>
                                                                    openMappingForm(cloId)
                                                                }
                                                            >
                                                                Add Mapping
                                                            </Button>
                                                        </div>

                                                        <p className="text-muted mb-2">
                                                            Total {cloMappings.length}{' '}
                                                            {cloMappings.length === 1
                                                                ? 'item'
                                                                : 'items'}.
                                                        </p>

                                                        {cloMappings.length === 0 ? (
                                                            <Alert variant="light">
                                                                This CLO has no mappings yet.
                                                                Click Add Mapping to begin.
                                                            </Alert>
                                                        ) : (
                                                            <div className="table-responsive">
                                                                <Table
                                                                    bordered
                                                                    striped
                                                                    className="mb-0"
                                                                >
                                                                    <thead>
                                                                        <tr>
                                                                            <th>#</th>
                                                                            <th>Program Batch</th>
                                                                            <th>PLO</th>
                                                                            <th>Academic Term</th>
                                                                            <th>Learning Type</th>
                                                                            <th>Level</th>
                                                                            <th>Emphasis Level</th>
                                                                            <th className="text-center" style={{ width: '110px' }}>Actions</th>
                                                                        </tr>
                                                                    </thead>

                                                                    <tbody>
                                                                        {cloMappings.map(
                                                                            (mapping, mappingIndex) => (
                                                                                <tr key={mapping._id}>
                                                                                    <td>
                                                                                        {mappingIndex + 1}
                                                                                    </td>
                                                                                    <td>
                                                                                        {mapping.batch}
                                                                                    </td>
                                                                                    <td>
                                                                                        {mapping.plo?.code}
                                                                                        {mapping.plo?.title
                                                                                            ? ` - ${mapping.plo.title}`
                                                                                            : ''}
                                                                                    </td>
                                                                                    <td>
                                                                                        {getTermLabel(
                                                                                            mapping.academicTerm
                                                                                        )}
                                                                                    </td>
                                                                                    <td>
                                                                                        {mapping.learningType || '—'}
                                                                                    </td>
                                                                                    <td>
                                                                                        {mapping.level || '—'}
                                                                                    </td>
                                                                                    <td>
                                                                                        {mapping.emphasisLevel || '—'}
                                                                                    </td>
                                                                                    <td className="text-center">
                                                                                        <div className="d-flex gap-1 justify-content-center">
                                                                                            <Button
                                                                                                size="sm"
                                                                                                variant={
                                                                                                    editingMappingId === String(mapping._id)
                                                                                                        ? 'primary'
                                                                                                        : 'outline-primary'
                                                                                                }
                                                                                                title="Edit mapping"
                                                                                                onClick={() =>
                                                                                                    openEditMapping(cloId, mapping)
                                                                                                }
                                                                                            >
                                                                                                <Pencil size={15} />
                                                                                            </Button>
                                                                                            <Button
                                                                                                size="sm"
                                                                                                variant="outline-danger"
                                                                                                title="Delete mapping"
                                                                                                onClick={() =>
                                                                                                    handleDeleteMapping(clo.code, mapping)
                                                                                                }
                                                                                            >
                                                                                                <Trash2 size={15} />
                                                                                            </Button>
                                                                                        </div>
                                                                                    </td>
                                                                                </tr>
                                                                            )
                                                                        )}
                                                                    </tbody>
                                                                </Table>
                                                            </div>
                                                        )}

                                                        {mappingCloId === cloId && (
                                                            <Card className="mt-3">
                                                                <Card.Header>
                                                                    <strong>
                                                                        {editingMappingId ? 'Edit' : 'Add'} PLO Mapping for {clo.code}
                                                                    </strong>
                                                                </Card.Header>

                                                                <Card.Body>
                                                                    <Form
                                                                        onSubmit={handleCreateMapping}
                                                                    >
                                                                        <Row className="g-3">
                                                                            <Col md={6}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        Program Batch
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.batch}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'batch',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                        required
                                                                                    >
                                                                                        <option value="">
                                                                                            Select batch
                                                                                        </option>

                                                                                        {(mappingForm.batch && !batches.includes(mappingForm.batch)
                                                                                            ? [...batches, mappingForm.batch]
                                                                                            : batches
                                                                                        ).map((batch) => (
                                                                                            <option
                                                                                                key={batch}
                                                                                                value={batch}
                                                                                            >
                                                                                                {batch}
                                                                                            </option>
                                                                                        ))}
                                                                                    </Form.Select>

                                                                                    {batches.length === 0 && (
                                                                                        <Form.Text className="text-danger">
                                                                                            No batches found among
                                                                                            students enrolled in this course.
                                                                                        </Form.Text>
                                                                                    )}
                                                                                </Form.Group>
                                                                            </Col>

                                                                            <Col md={6}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        Academic Term
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.academicTermId}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'academicTermId',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                        required
                                                                                    >
                                                                                        <option value="">
                                                                                            Select academic term
                                                                                        </option>

                                                                                        {terms.map((term) => (
                                                                                            <option
                                                                                                key={term._id}
                                                                                                value={term._id}
                                                                                            >
                                                                                                {getTermLabel(term)}
                                                                                            </option>
                                                                                        ))}
                                                                                    </Form.Select>

                                                                                    {terms.length === 0 && (
                                                                                        <Form.Text className="text-danger">
                                                                                            No academic terms found.
                                                                                            Ask the admin to add one.
                                                                                        </Form.Text>
                                                                                    )}
                                                                                </Form.Group>
                                                                            </Col>

                                                                            <Col md={12}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        PLO
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.ploId}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'ploId',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                        required
                                                                                    >
                                                                                        <option value="">
                                                                                            Select PLO
                                                                                        </option>

                                                                                        {plos.map((plo) => (
                                                                                            <option
                                                                                                key={plo._id}
                                                                                                value={plo._id}
                                                                                            >
                                                                                                {plo.code} - {plo.title}
                                                                                            </option>
                                                                                        ))}
                                                                                    </Form.Select>
                                                                                </Form.Group>
                                                                            </Col>

                                                                            <Col md={4}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        Learning Type
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.learningType}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'learningType',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        <option value="Cognitive">
                                                                                            Cognitive
                                                                                        </option>
                                                                                        <option value="Psychomotor">
                                                                                            Psychomotor
                                                                                        </option>
                                                                                        <option value="Affective">
                                                                                            Affective
                                                                                        </option>
                                                                                    </Form.Select>
                                                                                </Form.Group>
                                                                            </Col>

                                                                            <Col md={4}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        Level
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.level}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'level',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        <option value="">
                                                                                            Select level
                                                                                        </option>
                                                                                        <option value="1 - Remember">
                                                                                            1 - Remember
                                                                                        </option>
                                                                                        <option value="2 - Understand">
                                                                                            2 - Understand
                                                                                        </option>
                                                                                        <option value="3 - Apply">
                                                                                            3 - Apply
                                                                                        </option>
                                                                                        <option value="4 - Analyze">
                                                                                            4 - Analyze
                                                                                        </option>
                                                                                        <option value="5 - Evaluate">
                                                                                            5 - Evaluate
                                                                                        </option>
                                                                                        <option value="6 - Create">
                                                                                            6 - Create
                                                                                        </option>
                                                                                    </Form.Select>
                                                                                </Form.Group>
                                                                            </Col>

                                                                            <Col md={4}>
                                                                                <Form.Group>
                                                                                    <Form.Label>
                                                                                        Emphasis Level
                                                                                    </Form.Label>
                                                                                    <Form.Select
                                                                                        value={mappingForm.emphasisLevel}
                                                                                        onChange={(e) =>
                                                                                            handleMappingChange(
                                                                                                'emphasisLevel',
                                                                                                e.target.value
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        <option value="">
                                                                                            Select emphasis
                                                                                        </option>
                                                                                        <option value="1 - High">
                                                                                            1 - High
                                                                                        </option>
                                                                                        <option value="2 - Medium">
                                                                                            2 - Medium
                                                                                        </option>
                                                                                        <option value="3 - Low">
                                                                                            3 - Low
                                                                                        </option>
                                                                                    </Form.Select>
                                                                                </Form.Group>
                                                                            </Col>
                                                                        </Row>

                                                                        <div className="d-flex gap-2 mt-4">
                                                                            <Button
                                                                                type="submit"
                                                                                variant="success"
                                                                                disabled={
                                                                                    savingMapping ||
                                                                                    batches.length === 0 ||
                                                                                    terms.length === 0 ||
                                                                                    plos.length === 0
                                                                                }
                                                                            >
                                                                                {savingMapping
                                                                                    ? 'Saving...'
                                                                                    : editingMappingId
                                                                                        ? 'Update Mapping'
                                                                                        : 'Save Mapping'}
                                                                            </Button>

                                                                            <Button
                                                                                type="button"
                                                                                variant="danger"
                                                                                onClick={closeMappingForm}
                                                                            >
                                                                                Close
                                                                            </Button>
                                                                        </div>
                                                                    </Form>
                                                                </Card.Body>
                                                            </Card>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                );
                            })}
                        </tbody>
                    </Table>
                </div>
            )}
        </div>
    );
}

export default CLOList;
