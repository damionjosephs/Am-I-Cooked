const { Router } = require('express');
const { uploadResume } = require('../middleware/upload.middleware');
const { health, createAnalysis } = require('../controllers/analysis.controller');

const router = Router();

router.get('/health', health);
router.post('/analysis', uploadResume, createAnalysis);

module.exports = router;
