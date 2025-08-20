// routes/imageRoutes.js
const express = require('express');
const multer = require('multer');
const path = require('path');
const ImageController = require('../controllers/imageController');

const router = express.Router();
const imageController = new ImageController();

// Multer konfigürasyonu
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/uploads/');
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'upload_' + uniqueSuffix + path.extname(file.originalname));
    }
});

const fileFilter = (req, file, cb) => {
    // MIME type kontrolü
    if (file.mimetype.startsWith('image/')) {
        cb(null, true);
    } else {
        cb(new Error('Sadece görüntü dosyaları kabul edilir!'), false);
    }
};

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB
        files: 1
    },
    fileFilter: fileFilter
});

// Routes
router.post('/upload', upload.single('image'), imageController.uploadAndProcessImage.bind(imageController));
router.get('/processed', imageController.getProcessedImages.bind(imageController));
router.get('/status', imageController.getSystemStatus.bind(imageController));
router.post('/cleanup', imageController.cleanupFiles.bind(imageController));

module.exports = router;