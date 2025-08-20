const express = require('express');
const cors = require('cors');
const path = require('path');
const multer = require('multer'); 

// Routes
const imageRoutes = require('./routes/imageRoutes');

const app = express();

// Middleware
app.use(cors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Request logging middleware
app.use((req, res, next) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${req.method} ${req.url}`);
    next();
});

// Static files
app.use(express.static('public'));
app.use('/processed', express.static('public/processed'));
app.use('/uploads', express.static('public/uploads'));

// API Routes
app.use('/api/images', imageRoutes);

// Ana sayfa rotası
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Health check endpoint
app.get('/health', (req, res) => {
    const memUsage = process.memoryUsage();
    
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        uptime: Math.floor(process.uptime()),
        memory: {
            rss: `${Math.round(memUsage.rss / 1024 / 1024)} MB`,
            heapTotal: `${Math.round(memUsage.heapTotal / 1024 / 1024)} MB`,
            heapUsed: `${Math.round(memUsage.heapUsed / 1024 / 1024)} MB`,
            external: `${Math.round(memUsage.external / 1024 / 1024)} MB`
        },
        platform: process.platform,
        nodeVersion: process.version,
        pid: process.pid
    });
});

// API info endpoint
app.get('/api', (req, res) => {
    res.json({
        name: 'Text Remover API',
        version: '1.0.0',
        description: 'Görüntülerden metin silme API\'si',
        endpoints: {
            upload: 'POST /api/images/upload',
            processed: 'GET /api/images/processed',
            status: 'GET /api/images/status',
            cleanup: 'POST /api/images/cleanup'
        }
    });
});

// 404 handler (düzeltilmiş)
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Endpoint bulunamadı',
        path: req.originalUrl,
        timestamp: new Date().toISOString()
    });
});

// Error handler
app.use((err, req, res, next) => {
    console.error('Genel hata:', err);
    
    // Multer hataları
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: 'Dosya boyutu çok büyük (max 10MB)'
            });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({
                success: false,
                message: 'Aynı anda sadece bir dosya yüklenebilir'
            });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({
                success: false,
                message: 'Beklenmeyen dosya alanı'
            });
        }
    }
    
    // Diğer hatalar
    const statusCode = err.statusCode || err.status || 500;
    
    res.status(statusCode).json({
        success: false,
        message: err.message || 'Sunucu hatası',
        timestamp: new Date().toISOString(),
        ...(process.env.NODE_ENV === 'development' && {
            stack: err.stack,
            details: err
        })
    });
});

module.exports = app;
