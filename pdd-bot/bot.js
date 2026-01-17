/**
 * PDD Practice Bot - Main Application
 * Telegram bot for practicing Russian driving theory exam
 */

const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const sessionManager = require('./src/sessionManager');
const questionService = require('./src/questionService');
const imageService = require('./src/imageService');
const statistics = require('./src/statistics');

// Configuration
const BOT_TOKEN = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
const PORT = process.env.PORT || 3000;
const POLLING = process.env.POLLING !== 'false';

// Rate limiting configuration
const RATE_LIMIT_WINDOW = 60 * 1000; // 1 minute
const MAX_REQUESTS_PER_WINDOW = 60;
const userRequestCounts = new Map();

// Total tickets and questions per ticket
const TOTAL_TICKETS = 40;
const QUESTIONS_PER_TICKET = 20;

class PDDBot {
  constructor() {
    this.bot = null;
    this.app = null;
    this.isShuttingDown = false;
  }

  /**
   * Initialize and start the bot
   */
  async start() {
    try {
      // Validate token
      if (!BOT_TOKEN) {
        console.error('[Bot] ERROR: BOT_TOKEN environment variable is not set');
        console.log('[Bot] Please set BOT_TOKEN or TELEGRAM_BOT_TOKEN environment variable');
        process.exit(1);
      }

      console.log('[Bot] Starting PDD Practice Bot...');

      // Initialize services
      await this.initializeServices();

      // Create bot instance
      this.bot = new TelegramBot(BOT_TOKEN, { polling: POLLING });

      // Set up bot handlers
      this.setupHandlers();

      // Set up health check server
      this.setupHealthCheck();

      // Set up graceful shutdown
      this.setupGracefulShutdown();

      console.log('[Bot] PDD Practice Bot is running!');
    } catch (error) {
      console.error('[Bot] Failed to start:', error);
      process.exit(1);
    }
  }

  /**
   * Initialize all services
   */
  async initializeServices() {
    console.log('[Bot] Initializing services...');
    
    await Promise.all([
      questionService.loadQuestions(),
      imageService.initialize()
    ]);

    console.log('[Bot] Services initialized');
    console.log('[Bot] Questions:', questionService.getStats());
    console.log('[Bot] Images:', imageService.getStats());
  }

  /**
   * Set up bot message and callback handlers
   */
  setupHandlers() {
    // Command handlers
    this.bot.onText(/\/start/, (msg) => this.handleStart(msg));
    this.bot.onText(/\/help/, (msg) => this.handleHelp(msg));
    this.bot.onText(/\/stats/, (msg) => this.handleStats(msg));
    this.bot.onText(/\/cancel/, (msg) => this.handleCancel(msg));

    // Callback query handler (for inline buttons)
    this.bot.on('callback_query', (query) => this.handleCallbackQuery(query));

    // Text message handler (for ticket selection buttons)
    this.bot.on('message', (msg) => this.handleMessage(msg));

    // Error handler
    this.bot.on('polling_error', (error) => {
      console.error('[Bot] Polling error:', error.message);
    });
  }

  /**
   * Set up health check HTTP server
   */
  setupHealthCheck() {
    this.app = express();

    this.app.get('/health', (req, res) => {
      const stats = {
        status: 'ok',
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        sessions: sessionManager.getStats(),
        questions: questionService.getStats(),
        images: imageService.getStats()
      };
      res.json(stats);
    });

    this.app.get('/', (req, res) => {
      res.send('PDD Practice Bot is running');
    });

    this.app.listen(PORT, () => {
      console.log(`[Bot] Health check server running on port ${PORT}`);
    });
  }

  /**
   * Set up graceful shutdown handlers
   */
  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      console.log(`\n[Bot] Received ${signal}, shutting down gracefully...`);

      try {
        if (this.bot) {
          await this.bot.stopPolling();
        }
        sessionManager.stopCleanupScheduler();
        console.log('[Bot] Shutdown complete');
        process.exit(0);
      } catch (error) {
        console.error('[Bot] Error during shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  /**
   * Rate limiting check
   * @param {number} userId - User ID
   * @returns {boolean} True if request should be allowed
   */
  checkRateLimit(userId) {
    const now = Date.now();
    const userKey = userId.toString();
    
    if (!userRequestCounts.has(userKey)) {
      userRequestCounts.set(userKey, { count: 1, windowStart: now });
      return true;
    }

    const userData = userRequestCounts.get(userKey);
    
    if (now - userData.windowStart > RATE_LIMIT_WINDOW) {
      // Reset window
      userData.count = 1;
      userData.windowStart = now;
      return true;
    }

    if (userData.count >= MAX_REQUESTS_PER_WINDOW) {
      return false;
    }

    userData.count++;
    return true;
  }

  /**
   * Handle /start command
   */
  async handleStart(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const firstName = msg.from.first_name || 'Пользователь';

    if (!this.checkRateLimit(userId)) {
      return;
    }

    // Reset session
    sessionManager.resetTicket(userId);

    const welcomeMessage = `
🚗 *Добро пожаловать в ПДД Тренажёр, ${firstName}!*

Этот бот поможет вам подготовиться к экзамену по правилам дорожного движения.

📋 *Как это работает:*
1. Выберите билет (1-40)
2. Отвечайте на вопросы
3. Получайте мгновенную обратную связь
4. Смотрите результаты в конце

🎯 *Для сдачи экзамена* нужно правильно ответить минимум на 90% вопросов.

Нажмите кнопку ниже, чтобы начать!
    `.trim();

    const keyboard = {
      reply_markup: {
        inline_keyboard: [
          [{ text: '📋 Выбрать билет', callback_data: 'select_ticket' }],
          [{ text: '❓ Помощь', callback_data: 'show_help' }]
        ]
      },
      parse_mode: 'Markdown'
    };

    await this.bot.sendMessage(chatId, welcomeMessage, keyboard);
  }

  /**
   * Handle /help command
   */
  async handleHelp(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (!this.checkRateLimit(userId)) {
      return;
    }

    await this.sendHelpMessage(chatId);
  }

  /**
   * Send help message
   */
  async sendHelpMessage(chatId) {
    const helpMessage = `
❓ *Помощь по боту ПДД Тренажёр*

*Доступные команды:*
/start - Начать работу с ботом
/help - Показать эту справку
/stats - Показать статистику бота
/cancel - Отменить текущий билет

*Как пользоваться:*
1. Нажмите "Выбрать билет" или /start
2. Выберите один из 40 билетов
3. Отвечайте на вопросы, нажимая кнопки ответов
4. После каждого ответа вы увидите, правильно ли вы ответили
5. В конце билета получите полную статистику

*Критерии оценки:*
🏆 90-100% - Отлично (экзамен сдан)
🎉 80-89% - Хорошо
👍 70-79% - Удовлетворительно
📚 50-69% - Требуется практика
💪 0-49% - Нужно больше заниматься

Удачи в подготовке к экзамену! 🍀
    `.trim();

    await this.bot.sendMessage(chatId, helpMessage, { parse_mode: 'Markdown' });
  }

  /**
   * Handle /stats command
   */
  async handleStats(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (!this.checkRateLimit(userId)) {
      return;
    }

    const sessionStats = sessionManager.getStats();
    const questionStats = questionService.getStats();

    const statsMessage = `
📊 *Статистика бота*

👥 Активных сессий: ${sessionStats.size}
📝 Всего вопросов: ${questionStats.totalQuestions}
📋 Всего билетов: ${questionStats.totalTickets}

💾 Использование памяти: ${sessionStats.memoryUsage}
📈 Попаданий в кэш: ${sessionStats.hitRate}
    `.trim();

    await this.bot.sendMessage(chatId, statsMessage, { parse_mode: 'Markdown' });
  }

  /**
   * Handle /cancel command
   */
  async handleCancel(msg) {
    const chatId = msg.chat.id;
    const userId = msg.from.id;

    if (!this.checkRateLimit(userId)) {
      return;
    }

    const session = sessionManager.getSession(userId);
    
    if (session.state === 'answering') {
      sessionManager.resetTicket(userId);
      await this.bot.sendMessage(
        chatId,
        '❌ Билет отменён.\n\nНажмите /start чтобы начать заново.',
        { 
          reply_markup: { remove_keyboard: true }
        }
      );
    } else {
      await this.bot.sendMessage(
        chatId,
        'Нет активного билета для отмены.\n\nНажмите /start чтобы начать.',
        { 
          reply_markup: { remove_keyboard: true }
        }
      );
    }
  }

  /**
   * Handle callback queries (inline button clicks)
   */
  async handleCallbackQuery(query) {
    const chatId = query.message.chat.id;
    const userId = query.from.id;
    const data = query.data;

    if (!this.checkRateLimit(userId)) {
      await this.bot.answerCallbackQuery(query.id, {
        text: '⚠️ Слишком много запросов. Подождите немного.',
        show_alert: true
      });
      return;
    }

    try {
      if (data === 'select_ticket') {
        await this.showTicketSelection(chatId, userId, query.message.message_id);
        await this.bot.answerCallbackQuery(query.id);
      } else if (data === 'show_help') {
        await this.sendHelpMessage(chatId);
        await this.bot.answerCallbackQuery(query.id);
      } else if (data === 'go_home') {
        sessionManager.resetTicket(userId);
        await this.handleStart({ chat: { id: chatId }, from: query.from });
        await this.bot.answerCallbackQuery(query.id);
      } else if (data.startsWith('ticket_')) {
        const ticketNumber = parseInt(data.replace('ticket_', ''));
        await this.startTicket(chatId, userId, ticketNumber);
        await this.bot.answerCallbackQuery(query.id);
      } else if (data.startsWith('answer_')) {
        await this.processAnswer(chatId, userId, query);
      } else if (data.startsWith('restart_ticket_')) {
        const ticketNumber = parseInt(data.replace('restart_ticket_', ''));
        await this.startTicket(chatId, userId, ticketNumber);
        await this.bot.answerCallbackQuery(query.id);
      }
    } catch (error) {
      console.error('[Bot] Error handling callback:', error);
      await this.bot.answerCallbackQuery(query.id, {
        text: '❌ Произошла ошибка. Попробуйте снова.',
        show_alert: true
      });
    }
  }

  /**
   * Handle text messages (for ticket number buttons)
   */
  async handleMessage(msg) {
    // Skip commands (they're handled separately)
    if (msg.text && msg.text.startsWith('/')) {
      return;
    }

    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const text = msg.text;

    if (!this.checkRateLimit(userId)) {
      return;
    }

    // Check if this is a ticket selection (number 1-40)
    if (text && /^([1-9]|[1-3][0-9]|40)$/.test(text.trim())) {
      const ticketNumber = parseInt(text.trim());
      const session = sessionManager.getSession(userId);
      
      if (session.state === 'selecting_ticket') {
        await this.startTicket(chatId, userId, ticketNumber);
        return;
      }
    }

    // Check if user is in a session and needs guidance
    const session = sessionManager.getSession(userId);
    if (session.state === 'idle') {
      // Offer to start
      await this.bot.sendMessage(
        chatId,
        'Нажмите /start чтобы начать тренировку по билетам ПДД.'
      );
    }
  }

  /**
   * Show ticket selection menu
   */
  async showTicketSelection(chatId, userId, messageIdToEdit = null) {
    sessionManager.setSelectingTicket(userId);

    // Create keyboard with ticket numbers in 4 columns
    const keyboard = [];
    
    for (let row = 0; row < 10; row++) {
      const rowButtons = [];
      for (let col = 0; col < 4; col++) {
        const ticketNum = row * 4 + col + 1;
        if (ticketNum <= TOTAL_TICKETS) {
          rowButtons.push(ticketNum.toString());
        }
      }
      keyboard.push(rowButtons);
    }

    const message = '📋 *Выберите билет для тренировки:*\n\nВ каждом билете 20 вопросов.';
    
    const options = {
      parse_mode: 'Markdown',
      reply_markup: {
        keyboard: keyboard,
        resize_keyboard: true,
        one_time_keyboard: true
      }
    };

    await this.bot.sendMessage(chatId, message, options);
  }

  /**
   * Start a ticket
   */
  async startTicket(chatId, userId, ticketNumber) {
    if (ticketNumber < 1 || ticketNumber > TOTAL_TICKETS) {
      await this.bot.sendMessage(
        chatId,
        `❌ Неверный номер билета. Выберите билет от 1 до ${TOTAL_TICKETS}.`
      );
      return;
    }

    // Start session
    sessionManager.startTicket(userId, ticketNumber);

    // Pre-cache images for this ticket
    imageService.preCacheTicket(ticketNumber).catch(() => {});

    await this.bot.sendMessage(
      chatId,
      `📝 *Билет ${ticketNumber}*\n\nНачинаем! Всего ${QUESTIONS_PER_TICKET} вопросов.`,
      { 
        parse_mode: 'Markdown',
        reply_markup: { remove_keyboard: true }
      }
    );

    // Send first question
    await this.sendQuestion(chatId, userId);
  }

  /**
   * Send current question to user
   */
  async sendQuestion(chatId, userId) {
    const session = sessionManager.getSession(userId);
    
    if (!session.currentTicket) {
      await this.bot.sendMessage(chatId, 'Сессия истекла. Нажмите /start чтобы начать заново.');
      return;
    }

    const ticketNumber = session.currentTicket;
    const questionIndex = session.currentQuestionIndex;
    const totalQuestions = questionService.getQuestionCount(ticketNumber);

    // Check if ticket is complete
    if (questionIndex >= totalQuestions) {
      await this.showResults(chatId, userId);
      return;
    }

    const question = questionService.getQuestion(ticketNumber, questionIndex);
    
    if (!question) {
      console.error(`[Bot] Question not found: ticket ${ticketNumber}, index ${questionIndex}`);
      await this.bot.sendMessage(chatId, 'Ошибка загрузки вопроса. Нажмите /start чтобы начать заново.');
      return;
    }

    // Format question
    const formatted = questionService.formatQuestion(question, questionIndex, totalQuestions);
    
    // Build message
    let messageText = `${formatted.progress.display}\n${formatted.progress.bar}\n\n`;
    messageText += `*Вопрос ${formatted.progress.current}:*\n${formatted.text}`;

    // Build answer options keyboard
    const answerKeyboard = formatted.options.map((option, index) => [{
      text: option,
      callback_data: `answer_${ticketNumber}_${questionIndex}_${index}`
    }]);

    const messageOptions = {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: answerKeyboard
      }
    };

    // Check if question has an image
    if (formatted.image || imageService.hasImage(ticketNumber, question.questionNumber)) {
      const imageData = await imageService.getImageForTelegram(ticketNumber, question.questionNumber);
      
      if (imageData) {
        try {
          await this.bot.sendPhoto(chatId, imageData.source, {
            caption: messageText,
            parse_mode: 'Markdown',
            reply_markup: {
              inline_keyboard: answerKeyboard
            }
          });
          return;
        } catch (error) {
          console.error('[Bot] Failed to send image:', error.message);
          // Fall through to send text-only message
        }
      }
    }

    // Send text-only message
    await this.bot.sendMessage(chatId, messageText, messageOptions);
  }

  /**
   * Process user's answer
   */
  async processAnswer(chatId, userId, query) {
    const data = query.data;
    const parts = data.split('_');
    
    if (parts.length !== 4) {
      await this.bot.answerCallbackQuery(query.id, {
        text: '❌ Неверный формат ответа',
        show_alert: true
      });
      return;
    }

    const ticketNumber = parseInt(parts[1]);
    const questionIndex = parseInt(parts[2]);
    const selectedOption = parseInt(parts[3]);

    const session = sessionManager.getSession(userId);

    // Verify session state
    if (session.currentTicket !== ticketNumber || session.currentQuestionIndex !== questionIndex) {
      await this.bot.answerCallbackQuery(query.id, {
        text: '⚠️ Этот вопрос уже был отвечен или сессия изменилась.',
        show_alert: true
      });
      return;
    }

    // Check the answer
    const result = questionService.checkAnswer(ticketNumber, questionIndex, selectedOption);

    // Record answer
    sessionManager.recordAnswer(
      userId,
      result.questionId,
      selectedOption,
      result.isCorrect
    );

    // Show feedback via alert
    let alertText;
    if (result.isCorrect) {
      alertText = '✅ Правильно!';
    } else {
      alertText = `❌ Неправильно.\n\nПравильный ответ:\n${result.correctAnswerText}`;
    }

    await this.bot.answerCallbackQuery(query.id, {
      text: alertText,
      show_alert: true
    });

    // Send next question or results
    await this.sendQuestion(chatId, userId);
  }

  /**
   * Show results after completing a ticket
   */
  async showResults(chatId, userId) {
    const session = sessionManager.getSession(userId);
    const ticketNumber = session.currentTicket;

    // Calculate results
    const results = statistics.calculateResults(session.answers, session.startTime);
    
    // Format and send results message
    const resultsMessage = statistics.formatResultsMessage(results, ticketNumber);
    const resultsKeyboard = statistics.getResultsKeyboard(ticketNumber);

    await this.bot.sendMessage(chatId, resultsMessage, {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: resultsKeyboard
      }
    });

    // Reset session to idle (but keep some data for potential restart)
    sessionManager.updateSession(userId, {
      state: 'idle',
      lastCompletedTicket: ticketNumber,
      lastResults: results
    });
  }
}

// Create and start the bot
const bot = new PDDBot();
bot.start();

module.exports = PDDBot;
