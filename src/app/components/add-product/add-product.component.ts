import { Component, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { ProductService } from '../../services/product.service';
import * as Quagga from 'quagga';

@Component({
  selector: 'app-add-product',
  templateUrl: './add-product.component.html',
  styleUrls: ['./add-product.component.css']
})
export class AddProductComponent implements OnDestroy {
  @ViewChild('scanner') scanner: ElementRef;
  
  product = { nombre: '', precio: 0, stock: 0, codigo_barras: '' };
  message = '';
  showScanner = false;
  isScanning = false;
  
  // Control simplificado de detección
  private codeHistory: string[] = [];
  private lastScanTime = 0;
  private confidenceScores: number[] = [];
  
  // Stats para mostrar al usuario
  public scanStats = {
    attempts: 0,
    lastCode: '',
    confidence: 0
  };

  constructor(private productService: ProductService) {}

  ngOnDestroy() {
    this.stopScanner();
  }

  toggleScanner() {
    if (!this.showScanner) {
      this.startScanner();
    } else {
      this.stopScanner();
    }
  }

  resetScanStats() {
    this.codeHistory = [];
    this.confidenceScores = [];
    this.scanStats = { attempts: 0, lastCode: '', confidence: 0 };
  }

  startScanner() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.message = '❌ Tu navegador no soporta acceso a la cámara';
      return;
    }

    this.resetScanStats();

    navigator.mediaDevices.getUserMedia({ 
      video: { 
        facingMode: 'environment',
        width: { ideal: 640 },
        height: { ideal: 480 }
      } 
    })
      .then(() => {
        this.showScanner = true;
        this.message = '📷 Iniciando cámara...';
        
        setTimeout(() => {
          this.initSimpleQuagga();
        }, 200);
      })
      .catch((error) => {
        console.error('Error accediendo a la cámara:', error);
        this.message = '❌ No se pudo acceder a la cámara. Verifica los permisos.';
      });
  }

  initSimpleQuagga() {
    if (!this.scanner || !this.scanner.nativeElement) {
      console.error('Elemento scanner no encontrado');
      this.message = '❌ Error inicializando scanner';
      return;
    }

    const config = {
      inputStream: {
        name: "Live",
        type: "LiveStream",
        target: this.scanner.nativeElement,
        constraints: {
          width: { min: 480, ideal: 640, max: 800 },
          height: { min: 320, ideal: 480, max: 600 },
          facingMode: "environment"
        }
      },
      decoder: {
        readers: [
          "ean_reader",
          "ean_8_reader", 
          "code_128_reader",
          "code_39_reader",
          "upc_reader"
        ]
      },
      locator: {
        patchSize: "medium",
        halfSample: true
      },
      locate: true,
      frequency: 10,
      debug: false
    };

    Quagga.init(config, (err) => {
      if (err) {
        console.error('Error inicializando Quagga:', err);
        this.message = '❌ Error inicializando el scanner';
        this.showScanner = false;
        return;
      }
      
      console.log("✅ Scanner inicializado");
      this.message = '📷 Scanner activo - Enfoca el código de barras';
      this.isScanning = true;
      Quagga.start();
      
      // Procesar cada intento de lectura
      Quagga.onProcessed((result) => {
        this.scanStats.attempts++;
      });

      // Cuando se detecta un código
      Quagga.onDetected((result) => {
        this.handleDetection(result);
      });
    });
  }

  handleDetection(result: any) {
    const code = result.codeResult.code;
    const currentTime = Date.now();
    
    // Evitar el mismo código muy seguido (menos de 1 segundo)
    if (currentTime - this.lastScanTime < 1000 && this.scanStats.lastCode === code) {
      return;
    }
    
    this.lastScanTime = currentTime;
    this.scanStats.lastCode = code;
    
    // Validaciones básicas más permisivas
    if (!this.isValidCode(code)) {
      console.log('Código rechazado:', code);
      return;
    }
    
    // Agregar a historial
    this.codeHistory.push(code);
    
    // Calcular confianza basada en repeticiones
    const codeCount = this.codeHistory.filter(c => c === code).length;
    const confidence = Math.min((codeCount / 2) * 100, 100); // 2 repeticiones = 100%
    this.scanStats.confidence = Math.round(confidence);
    
    console.log(`Código detectado: ${code}, Confianza: ${confidence}%`);
    
    // Si es la primera vez o confianza alta, aceptar
    if (codeCount === 1 || confidence >= 50) {
      this.acceptCode(code);
    }
  }

  isValidCode(code: string): boolean {
    // Validaciones más permisivas
    if (!code || code.length < 4) return false;
    
    // Rechazar códigos obviamente erróneos
    if (/^0+$/.test(code)) return false; // Solo ceros
    if (code.length === 1 && /\d/.test(code)) return false; // Un solo dígito
    
    return true;
  }

  acceptCode(code: string) {
    this.product.codigo_barras = code;
    
    console.log('✅ Código aceptado:', code);
    this.message = `✅ Código capturado: ${code}`;
    
    // Vibración si está disponible
    if ('vibrate' in navigator) {
      navigator.vibrate(200);
    }
    
    // Opcional: detener scanner automáticamente después de 2 segundos
    setTimeout(() => {
      if (this.product.codigo_barras === code) {
        // this.stopScanner(); // Descomenta si quieres que se cierre automáticamente
      }
    }, 2000);
  }

  // Función para limpiar y reiniciar
  clearDetection() {
    this.resetScanStats();
    this.product.codigo_barras = '';
    this.message = '🔄 Detección reiniciada';
  }

  // Función para aceptar manualmente el último código detectado
  acceptLastCode() {
    if (this.scanStats.lastCode) {
      this.acceptCode(this.scanStats.lastCode);
    }
  }

  stopScanner() {
    if (this.isScanning) {
      try {
        Quagga.stop();
        this.isScanning = false;
        console.log('Scanner detenido');
      } catch (error) {
        console.error('Error deteniendo scanner:', error);
      }
    }
    this.showScanner = false;
    this.resetScanStats();
    this.message = '';
  }

  addProduct() {
    if (!this.product.nombre || this.product.nombre.trim() === '') {
      this.message = '❌ El nombre del producto es obligatorio';
      return;
    }

    if (!this.product.precio || this.product.precio <= 0) {
      this.message = '❌ El precio debe ser mayor a 0';
      return;
    }

    if (this.product.stock < 0) {
      this.message = '❌ El stock no puede ser negativo';
      return;
    }

    this.productService.addProduct(this.product).subscribe(
      (res) => {
        console.log('Producto registrado:', res);
        this.message = '✅ Producto registrado correctamente';
        this.product = { nombre: '', precio: 0, stock: 0, codigo_barras: '' };
        this.stopScanner();
      },
      (err) => {
        console.error('Error registrando producto:', err);
        this.message = '❌ Error al registrar producto';
      }
    );
  }
}