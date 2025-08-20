# -*- coding: utf-8 -*-
import cv2
import numpy as np
import sys
import os

# Komut satırından argümanları al
if len(sys.argv) < 3:
    print("Kullanım: python text_remover.py <girdi_resmi> <çıktı_dosya_yolu> [opsiyonel_mod]")
    sys.exit(1)

image_path = sys.argv[1]
output_path = sys.argv[2]

# Çıkış klasörünü oluştur
os.makedirs(os.path.dirname(output_path), exist_ok=True)

# Görüntüyü yükle (orijinal boyutta)
orig_image = cv2.imread(image_path)

if orig_image is None:
    print("Hata: Görüntü okunamadı ->", image_path)
    sys.exit(1)

# 1. Görüntüyü 1024x1024 boyutuna yeniden boyutlandır
target_size = (1024, 1024)
image = cv2.resize(orig_image.copy(), target_size)

# 2. Modelleri yükle ve ayarla
textDetectorEAST = cv2.dnn_TextDetectionModel_EAST(
    os.path.join(os.path.dirname(__file__), "frozen_east_text_detection.pb")
)
textDetectorDB50 = cv2.dnn_TextDetectionModel_DB(
    os.path.join(os.path.dirname(__file__), "DB_TD500_resnet50.onnx")
)
textDetectorDB18 = cv2.dnn_TextDetectionModel_DB(
    os.path.join(os.path.dirname(__file__), "DB_TD500_resnet18.onnx")
)

# Model parametreleri
conf_thresh = 0.8
nms_thresh = 0.4
bin_thresh = 0.3
poly_thresh = 0.5
mean = (122.67891434, 116.66876762, 104.00698793)

# EAST model ayarları
textDetectorEAST.setConfidenceThreshold(conf_thresh).setNMSThreshold(nms_thresh)
textDetectorEAST.setInputParams(1.0, target_size, (123.68, 116.78, 103.94), True)

# DB18 ve DB50 model ayarları
textDetectorDB18.setBinaryThreshold(bin_thresh).setPolygonThreshold(poly_thresh)
textDetectorDB18.setInputParams(1.0/255, target_size, mean, True)
textDetectorDB50.setBinaryThreshold(bin_thresh).setPolygonThreshold(poly_thresh)
textDetectorDB50.setInputParams(1.0/255, target_size, mean, True)

# 3. Maske ve anotasyon görüntülerini oluştur
inpaint_mask_all = np.zeros(image.shape[:2], dtype=np.uint8)
annotated_image = image.copy()

# 4. Metin tespiti yap (EAST, DB18, DB50)
boxesEAST, _ = textDetectorEAST.detect(image)
boxesDB18, _ = textDetectorDB18.detect(image)
boxesDB50, _ = textDetectorDB50.detect(image)

# 5. Tüm tespit edilen kutuları birleştir
all_boxes = []
if boxesEAST is not None:
    all_boxes.extend(boxesEAST)
if boxesDB18 is not None:
    all_boxes.extend(boxesDB18)
if boxesDB50 is not None:
    all_boxes.extend(boxesDB50)

# 6. Maskeyi ve anotasyonu oluştur
for box in all_boxes:
    cv2.fillPoly(inpaint_mask_all, [np.array(box, np.int32)], 255)
    cv2.polylines(annotated_image, [np.array(box, np.int32)], True, (0, 255, 0), 2)

# 7. Inpainting uygula
inpainted_image = cv2.inpaint(image, inpaint_mask_all, 5, cv2.INPAINT_NS)

# 8. (Opsiyonel) Orijinal boyuta geri döndür
if orig_image.shape[:2] != target_size:
    inpainted_image = cv2.resize(inpainted_image, (orig_image.shape[1], orig_image.shape[0]))

# 9. Sonucu kaydet
cv2.imwrite(output_path, inpainted_image)

print("Islem tamamlandi. Cikti:", output_path)
