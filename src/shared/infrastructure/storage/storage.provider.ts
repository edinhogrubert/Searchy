/**
 * Provedor de Armazenamento de Arquivos
 * Utiliza armazenamento local para aproveitar os 200 GB do Oracle Cloud Free Tier.
 * Abstração pronta para plugar S3 ou Cloudinary no futuro sem alterar o domínio.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Logger } from '../logger.ts';

export interface StorageProvider {
  upload(fileBuffer: Buffer, originalFilename: string, mimeType: string): Promise<string>;
  delete(fileUrl: string): Promise<void>;
  getUrl(filename: string): string;
}

export class LocalStorageProvider implements StorageProvider {
  private readonly logger = new Logger('LocalStorageProvider');
  private readonly uploadDir: string;
  private readonly publicBaseUrl: string;

  constructor(options?: { uploadDir?: string; publicBaseUrl?: string }) {
    this.uploadDir = path.resolve(options?.uploadDir || path.resolve(process.cwd(), 'uploads'));
    this.publicBaseUrl = options?.publicBaseUrl || '/uploads';

    if (!fs.existsSync(this.uploadDir)) {
      try {
        fs.mkdirSync(this.uploadDir, { recursive: true });
        this.logger.info(`Diretório de uploads inicializado: ${this.uploadDir}`);
      } catch (err) {
        this.logger.error('Falha ao criar diretório de uploads', { error: String(err) });
      }
    }
  }

  async upload(fileBuffer: Buffer, originalFilename: string, mimeType: string): Promise<string> {
    const ext = path.extname(originalFilename).replace(/[^a-zA-Z0-9.]/g, '') || '.jpg';
    const hash = crypto.randomBytes(16).toString('hex');
    const safeFilename = `${Date.now()}-${hash}${ext}`;
    const destinationPath = path.resolve(this.uploadDir, safeFilename);
    if (!destinationPath.startsWith(this.uploadDir + path.sep)) {
      throw new Error('Caminho de destino inválido.');
    }

    await fs.promises.writeFile(destinationPath, fileBuffer);
    this.logger.info(`Arquivo salvo com sucesso`, { filename: safeFilename, bytes: fileBuffer.length, mimeType });

    return `${this.publicBaseUrl}/${safeFilename}`;
  }

  async delete(fileUrl: string): Promise<void> {
    try {
      const filename = path.basename(fileUrl);
      const filePath = path.resolve(this.uploadDir, filename);
      if (!filePath.startsWith(this.uploadDir + path.sep)) {
        this.logger.warn('Tentativa de acesso fora do diretório de uploads bloqueada', { url: fileUrl });
        return;
      }
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        this.logger.info(`Arquivo removido com sucesso: ${filename}`);
      }
    } catch (err) {
      this.logger.warn(`Não foi possível remover arquivo do storage`, { url: fileUrl, error: String(err) });
    }
  }

  getUrl(filename: string): string {
    return `${this.publicBaseUrl}/${path.basename(filename)}`;
  }
}
