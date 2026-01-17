/**
 * Image Service Module
 * Handles image loading and caching for PDD questions
 */

const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const LRUCache = require('../utils/cache');

// Constants
const IMAGES_DIR = path.join(__dirname, '..', 'images');
const MAX_CACHED_IMAGES = 200;
const IMAGE_CACHE_TTL = 60 * 60 * 1000; // 1 hour

class ImageService {
  constructor() {
    this.imageCache = new LRUCache(MAX_CACHED_IMAGES, IMAGE_CACHE_TTL);
    this.availableImages = new Set();
    this.isInitialized = false;
  }

  /**
   * Initialize the image service
   * Scans the images directory and builds an index
   */
  async initialize() {
    try {
      // Ensure images directory exists
      try {
        await fsPromises.access(IMAGES_DIR);
      } catch {
        await fsPromises.mkdir(IMAGES_DIR, { recursive: true });
        console.log('[ImageService] Created images directory');
      }

      // Scan for available images
      const files = await fsPromises.readdir(IMAGES_DIR);
      
      for (const file of files) {
        if (this.isImageFile(file)) {
          // Store without extension for easier lookup
          const baseName = path.basename(file, path.extname(file));
          this.availableImages.add(baseName);
        }
      }

      this.isInitialized = true;
      console.log(`[ImageService] Initialized with ${this.availableImages.size} images`);
    } catch (error) {
      console.error('[ImageService] Failed to initialize:', error.message);
      this.isInitialized = true; // Continue without images
    }
  }

  /**
   * Check if file is an image
   * @param {string} filename - Filename to check
   * @returns {boolean}
   */
  isImageFile(filename) {
    const ext = path.extname(filename).toLowerCase();
    return ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext);
  }

  /**
   * Get image path for a question
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @returns {string|null} Full path to image or null if not found
   */
  getImagePath(ticketNumber, questionNumber) {
    const imageName = `${ticketNumber}_${questionNumber}`;
    
    if (!this.availableImages.has(imageName)) {
      return null;
    }

    // Check for different extensions
    const extensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    
    for (const ext of extensions) {
      const fullPath = path.join(IMAGES_DIR, imageName + ext);
      if (fs.existsSync(fullPath)) {
        return fullPath;
      }
    }

    return null;
  }

  /**
   * Get image buffer for a question (cached)
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @returns {Promise<Buffer|null>} Image buffer or null
   */
  async getImageBuffer(ticketNumber, questionNumber) {
    const cacheKey = `${ticketNumber}_${questionNumber}`;
    
    // Check cache first
    let buffer = this.imageCache.get(cacheKey);
    if (buffer) {
      return buffer;
    }

    // Load from disk
    const imagePath = this.getImagePath(ticketNumber, questionNumber);
    if (!imagePath) {
      return null;
    }

    try {
      buffer = await fsPromises.readFile(imagePath);
      this.imageCache.set(cacheKey, buffer);
      return buffer;
    } catch (error) {
      console.error(`[ImageService] Failed to read image ${cacheKey}:`, error.message);
      return null;
    }
  }

  /**
   * Get image stream for a question
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @returns {ReadStream|null}
   */
  getImageStream(ticketNumber, questionNumber) {
    const imagePath = this.getImagePath(ticketNumber, questionNumber);
    if (!imagePath) {
      return null;
    }

    return fs.createReadStream(imagePath);
  }

  /**
   * Check if an image exists for a question
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @returns {boolean}
   */
  hasImage(ticketNumber, questionNumber) {
    const imageName = `${ticketNumber}_${questionNumber}`;
    return this.availableImages.has(imageName);
  }

  /**
   * Pre-cache images for a ticket
   * @param {number} ticketNumber - Ticket number
   */
  async preCacheTicket(ticketNumber) {
    const promises = [];
    
    for (let q = 1; q <= 20; q++) {
      if (this.hasImage(ticketNumber, q)) {
        promises.push(this.getImageBuffer(ticketNumber, q));
      }
    }

    await Promise.all(promises);
  }

  /**
   * Get cache statistics
   * @returns {Object}
   */
  getStats() {
    return {
      availableImages: this.availableImages.size,
      cacheStats: this.imageCache.getStats(),
      isInitialized: this.isInitialized
    };
  }

  /**
   * Clear image cache
   */
  clearCache() {
    this.imageCache.clear();
  }

  /**
   * Get image info for Telegram
   * Returns the path formatted for use with sendPhoto
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @returns {Object|null} Object with source property or null
   */
  async getImageForTelegram(ticketNumber, questionNumber) {
    const imagePath = this.getImagePath(ticketNumber, questionNumber);
    
    if (!imagePath) {
      return null;
    }

    // For local files, we can use the path directly
    // node-telegram-bot-api accepts file paths
    return {
      source: imagePath,
      filename: path.basename(imagePath)
    };
  }

  /**
   * Add a new image (for testing/admin purposes)
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionNumber - Question number
   * @param {Buffer} imageBuffer - Image data
   * @param {string} extension - File extension (default: jpg)
   */
  async addImage(ticketNumber, questionNumber, imageBuffer, extension = 'jpg') {
    const filename = `${ticketNumber}_${questionNumber}.${extension}`;
    const fullPath = path.join(IMAGES_DIR, filename);
    
    await fsPromises.writeFile(fullPath, imageBuffer);
    this.availableImages.add(`${ticketNumber}_${questionNumber}`);
    
    // Invalidate cache for this image
    this.imageCache.delete(`${ticketNumber}_${questionNumber}`);
    
    return fullPath;
  }
}

// Export singleton instance
module.exports = new ImageService();
