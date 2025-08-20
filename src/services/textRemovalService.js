const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs-extra');

class TextRemovalService {
    constructor() {
        // Python script yolu düzeltildi
        this.pythonScriptPath = path.join(__dirname, '../../python_scripts/text_remover.py');
        this.uploadsDir = path.join(__dirname, '../../public/uploads');
        this.processedDir = path.join(__dirname, '../../public/processed');
        
        // Dizinlerin varlığını kontrol et ve oluştur
        this.ensureDirectories();
    }

    async ensureDirectories() {
        try {
            await fs.ensureDir(this.uploadsDir);
            await fs.ensureDir(this.processedDir);
            console.log('✓ Servis dizinleri hazır');
        } catch (error) {
            console.error('✗ Servis dizinleri oluşturulamadı:', error);
        }
    }

    /**
     * Python script'inin varlığını kontrol eder
     */
    async checkPythonScript() {
        try {
            await fs.access(this.pythonScriptPath);
            return true;
        } catch (error) {
            console.error('Python script bulunamadı:', this.pythonScriptPath);
            return false;
        }
    }

    /**
     * Görüntüden metni siler
     * @param {string} inputPath - Giriş görüntü yolu
     * @param {string} filename - Dosya adı
     * @returns {Promise<Object>} İşlem sonucu
     */
    async removeTextFromImage(inputPath, filename) {
        return new Promise(async (resolve, reject) => {
            try {
                // Python script kontrolü
                const scriptExists = await this.checkPythonScript();
                if (!scriptExists) {
                    throw new Error('Python script bulunamadı. Lütfen text_remover.py dosyasını python_scripts klasörüne yerleştirin.');
                }

                // Giriş dosyasının varlığını kontrol et
                if (!await fs.pathExists(inputPath)) {
                    throw new Error('Giriş dosyası bulunamadı');
                }

                // Çıkış dosya yolu
                const timestamp = Date.now();
                const fileExt = path.extname(filename);
                const baseName = path.basename(filename, fileExt);
                const outputFilename = `processed_${timestamp}_${baseName}${fileExt}`;
                const outputPath = path.join(this.processedDir, outputFilename);

                console.log(`İşlem başlatılıyor: ${filename}`);
                console.log(`Python script: ${this.pythonScriptPath}`);
                console.log(`Giriş: ${inputPath}`);
                console.log(`Çıkış: ${outputPath}`);

                // Python script'ini çalıştır
                const pythonProcess = spawn('python', [
                    this.pythonScriptPath,
                    inputPath,
                    outputPath,
                    'auto' // Otomatik mod
                ], {
                    stdio: ['pipe', 'pipe', 'pipe']
                });

                let stdout = '';
                let stderr = '';

                // Python çıktısını yakala
                pythonProcess.stdout.on('data', (data) => {
                    stdout += data.toString();
                });

                pythonProcess.stderr.on('data', (data) => {
                    stderr += data.toString();
                    console.error('Python stderr:', data.toString());
                });

                // Timeout ayarla (60 saniye)
                const timeout = setTimeout(() => {
                    pythonProcess.kill();
                    reject(new Error('İşlem zaman aşımına uğradı (60 saniye)'));
                }, 60000);

                // Python işlemi tamamlandığında
                pythonProcess.on('close', async (code) => {
                    clearTimeout(timeout);
                    
                    try {
                        console.log(`Python işlemi tamamlandı. Kod: ${code}`);
                        console.log('Python stdout:', stdout);
                        
                        if (code === 0) {
                            // Çıkış dosyasının oluşturulup oluşturulmadığını kontrol et
                            const outputExists = await fs.pathExists(outputPath);
                            if (!outputExists) {
                                throw new Error('İşlenmiş dosya oluşturulamadı');
                            }

                            // Dosya boyutunu kontrol et
                            const stats = await fs.stat(outputPath);
                            
                            // Python çıktısını parse etmeye çalış
                            let result = {};
                            if (stdout.trim()) {
                                try {
                                    result = JSON.parse(stdout.trim());
                                } catch (parseError) {
                                    console.warn('Python çıktısı JSON parse edilemedi:', parseError);
                                    result = { success: true, message: 'İşlem tamamlandı' };
                                }
                            }
                            
                            resolve({
                                success: true,
                                message: result.message || 'Metin başarıyla silindi',
                                originalFile: filename,
                                processedFile: outputFilename,
                                processedPath: `/processed/${outputFilename}`,
                                fileSize: this.formatFileSize(stats.size),
                                timestamp: new Date().toISOString(),
                                processingDetails: result
                            });
                        } else {
                            // Hata durumu
                            let errorMessage = 'Python script hatası';
                            
                            if (stdout.trim()) {
                                try {
                                    const result = JSON.parse(stdout.trim());
                                    errorMessage = result.message || errorMessage;
                                } catch (e) {
                                    errorMessage = stdout.trim() || stderr.trim() || errorMessage;
                                }
                            } else if (stderr.trim()) {
                                errorMessage = stderr.trim();
                            }
                            
                            throw new Error(errorMessage);
                        }
                    } catch (error) {
                        reject(new Error(`Sonuç işlenirken hata: ${error.message}`));
                    }
                });

                pythonProcess.on('error', (error) => {
                    clearTimeout(timeout);
                    console.error('Python process hatası:', error);
                    
                    if (error.code === 'ENOENT') {
                        reject(new Error('Python bulunamadı. Lütfen Python kurulumunu kontrol edin.'));
                    } else {
                        reject(new Error(`Python process hatası: ${error.message}`));
                    }
                });

            } catch (error) {
                reject(new Error(`Servis hatası: ${error.message}`));
            }
        });
    }

    /**
     * Dosya boyutunu human-readable formata çevirir
     * @param {number} bytes - Byte cinsinden boyut
     * @returns {string} Formatlanmış boyut
     */
    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    /**
     * Eski dosyaları temizler
     * @param {number} maxAgeHours - Maksimum yaş (saat)
     */
    async cleanupOldFiles(maxAgeHours = 24) {
        try {
            const maxAge = Date.now() - (maxAgeHours * 60 * 60 * 1000);
            let uploadCount = 0;
            let processedCount = 0;
            
            // Upload klasörünü temizle
            if (await fs.pathExists(this.uploadsDir)) {
                const uploadFiles = await fs.readdir(this.uploadsDir);
                for (const file of uploadFiles) {
                    const filePath = path.join(this.uploadsDir, file);
                    const stats = await fs.stat(filePath);
                    
                    if (stats.mtime.getTime() < maxAge) {
                        await fs.remove(filePath);
                        uploadCount++;
                        console.log(`Eski upload dosyası silindi: ${file}`);
                    }
                }
            }
            
            // Processed klasörünü temizle
            if (await fs.pathExists(this.processedDir)) {
                const processedFiles = await fs.readdir(this.processedDir);
                for (const file of processedFiles) {
                    const filePath = path.join(this.processedDir, file);
                    const stats = await fs.stat(filePath);
                    
                    if (stats.mtime.getTime() < maxAge) {
                        await fs.remove(filePath);
                        processedCount++;
                        console.log(`Eski processed dosyası silindi: ${file}`);
                    }
                }
            }

            console.log(`Temizlik tamamlandı: ${uploadCount} upload, ${processedCount} processed dosya silindi`);
            return { uploadCount, processedCount };
        } catch (error) {
            console.error('Dosya temizleme hatası:', error);
            throw error;
        }
    }

    /**
     * Desteklenen dosya formatlarını kontrol eder
     * @param {string} filename - Dosya adı
     * @returns {boolean} Desteklenip desteklenmediği
     */
    isSupportedImageFormat(filename) {
        const supportedFormats = ['.jpg', '.jpeg', '.png', '.bmp', '.tiff', '.tif', '.webp'];
        const ext = path.extname(filename).toLowerCase();
        return supportedFormats.includes(ext);
    }

    /**
     * Dosya MIME type kontrolü
     * @param {string} mimetype - MIME type
     * @returns {boolean} Geçerli olup olmadığı
     */
    isSupportedMimeType(mimetype) {
        const supportedTypes = [
            'image/jpeg',
            'image/jpg', 
            'image/png',
            'image/bmp',
            'image/tiff',
            'image/webp'
        ];
        return supportedTypes.includes(mimetype.toLowerCase());
    }
}

module.exports = TextRemovalService;