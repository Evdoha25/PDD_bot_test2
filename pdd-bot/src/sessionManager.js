/**
 * Session Manager Module
 * Handles user session data with LRU caching
 */

const LRUCache = require('../utils/cache');

// Session cache configuration
const SESSION_MAX_SIZE = 5000;
const SESSION_TTL = 30 * 60 * 1000; // 30 minutes
const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

class SessionManager {
  constructor() {
    this.sessions = new LRUCache(SESSION_MAX_SIZE, SESSION_TTL);
    this.cleanupTimer = null;
    this.startCleanupScheduler();
  }

  /**
   * Create a new session for a user
   * @param {number} userId - Telegram user ID
   * @returns {Object} New session object
   */
  createSession(userId) {
    const session = {
      userId,
      currentTicket: null,
      currentQuestionIndex: 0,
      answers: [],
      startTime: null,
      lastActivity: new Date().toISOString(),
      state: 'idle' // idle, selecting_ticket, answering
    };
    
    this.sessions.set(userId.toString(), session);
    return session;
  }

  /**
   * Get or create session for a user
   * @param {number} userId - Telegram user ID
   * @returns {Object} Session object
   */
  getSession(userId) {
    const key = userId.toString();
    let session = this.sessions.get(key);
    
    if (!session) {
      session = this.createSession(userId);
    } else {
      // Update last activity
      session.lastActivity = new Date().toISOString();
      this.sessions.set(key, session);
    }
    
    return session;
  }

  /**
   * Update session data
   * @param {number} userId - Telegram user ID
   * @param {Object} updates - Fields to update
   * @returns {Object} Updated session
   */
  updateSession(userId, updates) {
    const key = userId.toString();
    let session = this.sessions.get(key);
    
    if (!session) {
      session = this.createSession(userId);
    }
    
    // Apply updates
    Object.assign(session, updates, {
      lastActivity: new Date().toISOString()
    });
    
    this.sessions.set(key, session);
    return session;
  }

  /**
   * Start a new ticket for a user
   * @param {number} userId - Telegram user ID
   * @param {number} ticketNumber - Selected ticket (1-40)
   * @returns {Object} Updated session
   */
  startTicket(userId, ticketNumber) {
    return this.updateSession(userId, {
      currentTicket: ticketNumber,
      currentQuestionIndex: 0,
      answers: [],
      startTime: new Date().toISOString(),
      state: 'answering'
    });
  }

  /**
   * Record an answer for the current question
   * @param {number} userId - Telegram user ID
   * @param {string} questionId - Question identifier
   * @param {number} selectedOption - Selected answer index
   * @param {boolean} isCorrect - Whether the answer was correct
   * @returns {Object} Updated session
   */
  recordAnswer(userId, questionId, selectedOption, isCorrect) {
    const session = this.getSession(userId);
    
    const answer = {
      questionId,
      selectedOption,
      isCorrect,
      timestamp: new Date().toISOString()
    };
    
    session.answers.push(answer);
    session.currentQuestionIndex++;
    
    this.sessions.set(userId.toString(), session);
    return session;
  }

  /**
   * Get current progress for a user
   * @param {number} userId - Telegram user ID
   * @returns {Object} Progress information
   */
  getProgress(userId) {
    const session = this.getSession(userId);
    
    const correctAnswers = session.answers.filter(a => a.isCorrect).length;
    const totalAnswered = session.answers.length;
    
    return {
      currentQuestion: session.currentQuestionIndex,
      totalAnswered,
      correctAnswers,
      incorrectAnswers: totalAnswered - correctAnswers,
      ticket: session.currentTicket,
      startTime: session.startTime
    };
  }

  /**
   * Reset user's current ticket
   * @param {number} userId - Telegram user ID
   * @returns {Object} Reset session
   */
  resetTicket(userId) {
    return this.updateSession(userId, {
      currentTicket: null,
      currentQuestionIndex: 0,
      answers: [],
      startTime: null,
      state: 'idle'
    });
  }

  /**
   * Set user state to selecting ticket
   * @param {number} userId - Telegram user ID
   * @returns {Object} Updated session
   */
  setSelectingTicket(userId) {
    return this.updateSession(userId, {
      state: 'selecting_ticket'
    });
  }

  /**
   * Delete a user's session
   * @param {number} userId - Telegram user ID
   */
  deleteSession(userId) {
    this.sessions.delete(userId.toString());
  }

  /**
   * Start the cleanup scheduler
   */
  startCleanupScheduler() {
    this.cleanupTimer = setInterval(() => {
      const removed = this.sessions.cleanup();
      if (removed > 0) {
        console.log(`[SessionManager] Cleaned up ${removed} expired sessions`);
      }
    }, CLEANUP_INTERVAL);
    
    // Don't prevent process from exiting
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Stop the cleanup scheduler
   */
  stopCleanupScheduler() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  /**
   * Get cache statistics
   * @returns {Object}
   */
  getStats() {
    return {
      ...this.sessions.getStats(),
      memoryUsage: this.estimateMemoryUsage()
    };
  }

  /**
   * Estimate memory usage
   * @returns {string}
   */
  estimateMemoryUsage() {
    // Rough estimate: ~2KB per session
    const estimatedBytes = this.sessions.size * 2048;
    if (estimatedBytes < 1024) {
      return `${estimatedBytes} B`;
    } else if (estimatedBytes < 1024 * 1024) {
      return `${(estimatedBytes / 1024).toFixed(2)} KB`;
    } else {
      return `${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB`;
    }
  }

  /**
   * Check if user is in the middle of answering a ticket
   * @param {number} userId - Telegram user ID
   * @returns {boolean}
   */
  isAnswering(userId) {
    const session = this.sessions.get(userId.toString());
    return session && session.state === 'answering' && session.currentTicket !== null;
  }

  /**
   * Get total number of active sessions
   * @returns {number}
   */
  getActiveSessionCount() {
    return this.sessions.size;
  }
}

// Export singleton instance
module.exports = new SessionManager();
