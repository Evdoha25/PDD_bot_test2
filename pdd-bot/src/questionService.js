/**
 * Question Service Module
 * Handles loading and retrieving PDD questions
 */

const fs = require('fs').promises;
const path = require('path');

// Constants
const QUESTIONS_FILE = path.join(__dirname, '..', 'pdd_questions.json');
const QUESTIONS_PER_TICKET = 20;
const TOTAL_TICKETS = 40;

class QuestionService {
  constructor() {
    this.questionsData = null;
    this.ticketIndex = null;
    this.isLoaded = false;
    this.loadPromise = null;
  }

  /**
   * Load questions from JSON file
   * @returns {Promise<void>}
   */
  async loadQuestions() {
    // Prevent multiple simultaneous loads
    if (this.loadPromise) {
      return this.loadPromise;
    }

    if (this.isLoaded) {
      return;
    }

    this.loadPromise = this._doLoad();
    await this.loadPromise;
    this.loadPromise = null;
  }

  async _doLoad() {
    try {
      console.log('[QuestionService] Loading questions from file...');
      const data = await fs.readFile(QUESTIONS_FILE, 'utf8');
      this.questionsData = JSON.parse(data);
      
      // Build index by ticket number for faster access
      this.ticketIndex = {};
      
      for (const question of this.questionsData) {
        const ticketNum = question.ticketNumber;
        if (!this.ticketIndex[ticketNum]) {
          this.ticketIndex[ticketNum] = [];
        }
        this.ticketIndex[ticketNum].push(question);
      }

      // Sort questions within each ticket by question number
      for (const ticketNum of Object.keys(this.ticketIndex)) {
        this.ticketIndex[ticketNum].sort((a, b) => a.questionNumber - b.questionNumber);
      }

      this.isLoaded = true;
      console.log(`[QuestionService] Loaded ${this.questionsData.length} questions for ${Object.keys(this.ticketIndex).length} tickets`);
    } catch (error) {
      console.error('[QuestionService] Failed to load questions:', error.message);
      throw error;
    }
  }

  /**
   * Get questions for a specific ticket
   * @param {number} ticketNumber - Ticket number (1-40)
   * @returns {Array} Array of questions
   */
  getTicketQuestions(ticketNumber) {
    if (!this.isLoaded) {
      throw new Error('Questions not loaded. Call loadQuestions() first.');
    }

    if (ticketNumber < 1 || ticketNumber > TOTAL_TICKETS) {
      throw new Error(`Invalid ticket number: ${ticketNumber}. Must be between 1 and ${TOTAL_TICKETS}`);
    }

    return this.ticketIndex[ticketNumber] || [];
  }

  /**
   * Get a specific question from a ticket
   * @param {number} ticketNumber - Ticket number (1-40)
   * @param {number} questionIndex - Question index (0-based)
   * @returns {Object|null} Question object or null if not found
   */
  getQuestion(ticketNumber, questionIndex) {
    const questions = this.getTicketQuestions(ticketNumber);
    
    if (questionIndex < 0 || questionIndex >= questions.length) {
      return null;
    }

    return questions[questionIndex];
  }

  /**
   * Get total number of questions in a ticket
   * @param {number} ticketNumber - Ticket number (1-40)
   * @returns {number}
   */
  getQuestionCount(ticketNumber) {
    return this.getTicketQuestions(ticketNumber).length;
  }

  /**
   * Check if answer is correct
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionIndex - Question index
   * @param {number} selectedOption - Selected answer index (0-based)
   * @returns {Object} Result with isCorrect and correctAnswer
   */
  checkAnswer(ticketNumber, questionIndex, selectedOption) {
    const question = this.getQuestion(ticketNumber, questionIndex);
    
    if (!question) {
      throw new Error(`Question not found: ticket ${ticketNumber}, question ${questionIndex}`);
    }

    const isCorrect = selectedOption === question.correctAnswer;
    const correctAnswerText = question.options[question.correctAnswer];

    return {
      isCorrect,
      correctAnswer: question.correctAnswer,
      correctAnswerText,
      selectedOption,
      questionId: `${ticketNumber}_${questionIndex + 1}`
    };
  }

  /**
   * Get question ID
   * @param {number} ticketNumber - Ticket number
   * @param {number} questionIndex - Question index
   * @returns {string}
   */
  getQuestionId(ticketNumber, questionIndex) {
    return `${ticketNumber}_${questionIndex + 1}`;
  }

  /**
   * Get all available ticket numbers
   * @returns {Array<number>}
   */
  getAvailableTickets() {
    if (!this.isLoaded) {
      return Array.from({ length: TOTAL_TICKETS }, (_, i) => i + 1);
    }
    return Object.keys(this.ticketIndex).map(Number).sort((a, b) => a - b);
  }

  /**
   * Get statistics about loaded questions
   * @returns {Object}
   */
  getStats() {
    if (!this.isLoaded) {
      return {
        loaded: false,
        totalQuestions: 0,
        totalTickets: 0
      };
    }

    return {
      loaded: true,
      totalQuestions: this.questionsData.length,
      totalTickets: Object.keys(this.ticketIndex).length,
      questionsPerTicket: QUESTIONS_PER_TICKET
    };
  }

  /**
   * Check if questions are loaded
   * @returns {boolean}
   */
  isReady() {
    return this.isLoaded;
  }

  /**
   * Format question for display
   * @param {Object} question - Question object
   * @param {number} currentIndex - Current question index (0-based)
   * @param {number} totalQuestions - Total questions in ticket
   * @returns {Object} Formatted question data
   */
  formatQuestion(question, currentIndex, totalQuestions) {
    const progressBar = this.createProgressBar(currentIndex + 1, totalQuestions);
    
    return {
      text: question.text,
      options: question.options,
      image: question.image || null,
      progress: {
        current: currentIndex + 1,
        total: totalQuestions,
        display: `📊 Прогресс: ${currentIndex + 1}/${totalQuestions}`,
        bar: progressBar
      },
      ticketNumber: question.ticketNumber,
      questionNumber: question.questionNumber
    };
  }

  /**
   * Create a visual progress bar
   * @param {number} current - Current position
   * @param {number} total - Total items
   * @returns {string}
   */
  createProgressBar(current, total) {
    const filled = Math.round((current / total) * 10);
    const empty = 10 - filled;
    return '▓'.repeat(filled) + '░'.repeat(empty);
  }
}

// Export singleton instance
module.exports = new QuestionService();
