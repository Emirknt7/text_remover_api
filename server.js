const app = require('./src/app');
const fs = require('fs-extra');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || 'localhost';

// Gerekli klasörleri oluştur
async function createDirectories() {
    const dirs = [
        'public',
        'public/uploads',
        'public/processed',
        'python-scripts'
    ];
    
    console.log('📁 Gerekli klasörler oluşturuluyor...');
    
    for (const dir of dirs) {
        try {
            await fs.ensureDir(dir);
            console.log(`✓ Klasör hazır: ${dir}`);
        } catch (error) {
            console.error(`✗ Klasör oluşturulamadı: ${dir}`, error);
        }
    }
}

// Python script dosyasının varlığını kontrol et
async function checkPythonScript() {
    const scriptPath = path.join(__dirname, 'python_scripts', 'text_remover.py');
    
    try {
        await fs.access(scriptPath);
        console.log('✓ Python script bulundu');
        return true;
    } catch (error) {
        console.warn('⚠️ Python script bulunamadı:', scriptPath);
        console.log('💡 Python script\'ini python-scripts klasörüne kopyalayın');
        return false;
    }
}

// Python bağımlılıklarını kontrol et
function checkPythonDependencies() {
    return new Promise((resolve) => {
        const { spawn } = require('child_process');
        
        console.log('🐍 Python bağımlılıkları kontrol ediliyor...');
        
        const python = spawn('python', ['-c', 'import cv2, numpy; print("OK")']);
        
        python.stdout.on('data', (data) => {
            if (data.toString().includes('OK')) {
                console.log('✓ Python bağımlılıkları (OpenCV, NumPy) hazır');
                resolve(true);
            }
        });
        
        python.stderr.on('data', (data) => {
            console.warn('⚠️ Python bağımlılık uyarısı:', data.toString());
        });
        
        python.on('close', (code) => {
            if (code !== 0) {
                console.warn('⚠️ Python bağımlılıkları eksik olabilir');
                console.log('💡 Şu komutları çalıştırın:');
                console.log('   pip install opencv-python numpy');
                resolve(false);
            }
        });
        
        python.on('error', (error) => {
            console.warn('⚠️ Python bulunamadı:', error.message);
            console.log('💡 Python kurulumunu kontrol edin');
            resolve(false);
        });
        
        // 10 saniye timeout
        setTimeout(() => {
            python.kill();
            resolve(false);
        }, 10000);
    });
}

// Sunucu sağlık kontrolü
function setupHealthChecks() {
    // Graceful shutdown
    process.on('SIGTERM', () => {
        console.log('🛑 SIGTERM alındı, sunucu kapatılıyor...');
        process.exit(0);
    });
    
    process.on('SIGINT', () => {
        console.log('🛑 SIGINT alındı, sunucu kapatılıyor...');
        process.exit(0);
    });
    
    // Hata yakalama
    process.on('uncaughtException', (error) => {
        console.error('💥 Yakalanmamış hata:', error);
        process.exit(1);
    });
    
    process.on('unhandledRejection', (reason, promise) => {
        console.error('💥 İşlenmemiş Promise reddi:', reason);
        process.exit(1);
    });
}

// Otomatik temizlik işlemi
function setupCleanupJob() {
    console.log('🧹 Otomatik temizlik işlemi ayarlandı (her 6 saatte bir)');
    
    const cleanupInterval = setInterval(async () => {
        try {
            console.log('🧹 Otomatik temizlik başlatılıyor...');
            
            const TextRemovalService = require('./src/services/textRemovalService');
            const service = new TextRemovalService();
            await service.cleanupOldFiles(6);
            
            console.log('✓ Otomatik temizlik tamamlandı');
        } catch (error) {
            console.error('✗ Otomatik temizlik hatası:', error);
        }
    }, 6 * 60 * 60 * 1000); // 6 saat
    
    // Sunucu kapanırken interval'i temizle
    process.on('exit', () => {
        clearInterval(cleanupInterval);
    });
}

// Sunucuyu başlat
async function startServer() {
    try {
        console.log('🚀 Text Remover API başlatılıyor...\n');
        
        // Sistem kontrollerini yap
        await createDirectories();
        await checkPythonScript();
        await checkPythonDependencies();
        
        // Sağlık kontrollerini ayarla
        setupHealthChecks();
        
        // Sunucuyu başlat
        const server = app.listen(PORT, HOST, () => {
            console.log('\n' + '='.repeat(60));
            console.log('🎉 Text Remover API başarıyla başlatıldı!');
            console.log('='.repeat(60));
            console.log(`📍 Sunucu Adresi: http://${HOST}:${PORT}`);
            console.log(`🌐 Ana Sayfa: http://${HOST}:${PORT}`);
            console.log(`📊 API Durumu: http://${HOST}:${PORT}/api/images/status`);
            console.log(`💾 Sağlık Kontrolü: http://${HOST}:${PORT}/health`);
            console.log('='.repeat(60));
            console.log(`📂 Upload Klasörü: ${path.join(__dirname, 'public/uploads')}`);
            console.log(`📂 İşlenmiş Klasörü: ${path.join(__dirname, 'public/processed')}`);
            console.log(`🐍 Python Script: ${path.join(__dirname, 'python-scripts/text_remover.py')}`);
            console.log('='.repeat(60));
            console.log('✅ Sunucu hazır - istekleri kabul ediyor...\n');
        });
        
        // Otomatik temizlik işlemini ayarla
        setupCleanupJob();
        
        // Server referansını return et
        return server;
        
    } catch (error) {
        console.error('💥 Sunucu başlatma hatası:', error);
        process.exit(1);
    }
}

// Eğer bu dosya doğrudan çalıştırılıyorsa sunucuyu başlat
if (require.main === module) {
    startServer();
}

module.exports = startServer;
