const TextRemovalService = require('../services/textRemovalService');

class ImageController {
    constructor() {
        this.textRemovalService = new TextRemovalService();
    }

    /**
     * Dosya yükleme ve metin silme işlemi
     */
    async uploadAndProcessImage(req, res) {
        try {
            // Dosya yüklenmiş mi kontrol et
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    message: 'Lütfen bir görüntü dosyası yükleyin'
                });
            }

            const { file } = req;
            
            // Dosya formatını kontrol et
            if (!this.textRemovalService.isSupportedImageFormat(file.originalname)) {
                return res.status(400).json({
                    success: false,
                    message: 'Desteklenmeyen dosya formatı. Lütfen JPG, PNG, BMP veya TIFF formatında bir dosya yükleyin.'
                });
            }

            // Dosya boyutunu kontrol et (örnek: 10MB limit)
            if (file.size > 10 * 1024 * 1024) {
                return res.status(400).json({
                    success: false,
                    message: 'Dosya boyutu çok büyük. Maksimum 10MB olmalıdır.'
                });
            }

            console.log(`Dosya işleniyor: ${file.originalname}`);

            // Metin silme işlemini başlat
            const result = await this.textRemovalService.removeTextFromImage(
                file.path,
                file.originalname
            );

            // Başarılı yanıt
            res.json({
                success: true,
                message: 'Görüntü başarıyla işlendi',
                data: result
            });

        } catch (error) {
            console.error('İşlem hatası:', error);
            
            res.status(500).json({
                success: false,
                message: error.message || 'Görüntü işlenirken bir hata oluştu',
                error: process.env.NODE_ENV === 'development' ? error.stack : undefined
            });
        }
    }

    /**
     * İşlenmiş görüntü listesi
     */
    async getProcessedImages(req, res) {
        try {
            const fs = require('fs-extra');
            const path = require('path');
            
            const processedDir = path.join(__dirname, '../../public/processed');
            const files = await fs.readdir(processedDir);
            
            const imageFiles = [];
            
            for (const file of files) {
                const filePath = path.join(processedDir, file);
                const stats = await fs.stat(filePath);
                
                imageFiles.push({
                    filename: file,
                    url: `/processed/${file}`,
                    size: this.textRemovalService.formatFileSize(stats.size),
                    createdAt: stats.birthtime,
                    modifiedAt: stats.mtime
                });
            }
            
            // Tarihe göre sırala (en yeni önce)
            imageFiles.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

            res.json({
                success: true,
                message: 'İşlenmiş görüntüler listelendi',
                data: {
                    images: imageFiles,
                    count: imageFiles.length
                }
            });

        } catch (error) {
            console.error('Liste alma hatası:', error);
            
            res.status(500).json({
                success: false,
                message: 'İşlenmiş görüntüler listelenemedi',
                error: process.env.NODE_ENV === 'development' ? error.stack : undefined
            });
        }
    }

    /**
     * Sistem durumu kontrolü
     */
    async getSystemStatus(req, res) {
        try {
            const { spawn } = require('child_process');
            
            // Python ve OpenCV kurulumunu kontrol et
            const pythonCheck = new Promise((resolve) => {
                const python = spawn('python', ['--version']);
                python.on('close', (code) => {
                    resolve(code === 0);
                });
                python.on('error', () => {
                    resolve(false);
                });
            });

            const opencvCheck = new Promise((resolve) => {
                const opencv = spawn('python', ['-c', 'import cv2; print(cv2.__version__)']);
                let version = '';
                opencv.stdout.on('data', (data) => {
                    version += data.toString();
                });
                opencv.on('close', (code) => {
                    resolve(code === 0 ? version.trim() : false);
                });
                opencv.on('error', () => {
                    resolve(false);
                });
            });

            const [pythonAvailable, opencvVersion] = await Promise.all([pythonCheck, opencvCheck]);

            res.json({
                success: true,
                message: 'Sistem durumu kontrol edildi',
                data: {
                    python: {
                        available: pythonAvailable,
                        status: pythonAvailable ? 'Kurulu' : 'Bulunamadı'
                    },
                    opencv: {
                        available: !!opencvVersion,
                        version: opencvVersion || 'Bulunamadı',
                        status: opencvVersion ? 'Kurulu' : 'Bulunamadı'
                    },
                    server: {
                        status: 'Çalışıyor',
                        uptime: process.uptime(),
                        memory: process.memoryUsage(),
                        platform: process.platform,
                        nodeVersion: process.version
                    }
                }
            });

        } catch (error) {
            console.error('Sistem durumu kontrol hatası:', error);
            
            res.status(500).json({
                success: false,
                message: 'Sistem durumu kontrol edilemedi',
                error: process.env.NODE_ENV === 'development' ? error.stack : undefined
            });
        }
    }

    /**
     * Dosya temizleme işlemi
     */
    async cleanupFiles(req, res) {
        try {
            const maxAgeHours = req.body.maxAgeHours || 24;
            
            await this.textRemovalService.cleanupOldFiles(maxAgeHours);
            
            res.json({
                success: true,
                message: `${maxAgeHours} saatten eski dosyalar temizlendi`
            });

        } catch (error) {
            console.error('Dosya temizleme hatası:', error);
            
            res.status(500).json({
                success: false,
                message: 'Dosya temizleme işlemi başarısız',
                error: process.env.NODE_ENV === 'development' ? error.stack : undefined
            });
        }
    }
}

module.exports = ImageController;