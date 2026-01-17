/**
 * Statistics Module
 * Handles result calculation and formatting
 */

class Statistics {
  /**
   * Calculate results for a completed ticket
   * @param {Array} answers - Array of answer objects
   * @param {string} startTime - ISO timestamp when ticket was started
   * @returns {Object} Statistics object
   */
  calculateResults(answers, startTime) {
    const totalQuestions = answers.length;
    const correctAnswers = answers.filter(a => a.isCorrect).length;
    const incorrectAnswers = totalQuestions - correctAnswers;
    const percentage = totalQuestions > 0 
      ? Math.round((correctAnswers / totalQuestions) * 100) 
      : 0;

    // Calculate time spent
    const endTime = new Date();
    const start = startTime ? new Date(startTime) : endTime;
    const timeSpentMs = endTime - start;
    const timeSpent = this.formatDuration(timeSpentMs);

    // Determine result grade
    const grade = this.getGrade(percentage);

    return {
      totalQuestions,
      correctAnswers,
      incorrectAnswers,
      percentage,
      timeSpent,
      timeSpentMs,
      grade,
      passed: percentage >= 90, // Standard passing threshold for PDD
      answers
    };
  }

  /**
   * Format duration from milliseconds
   * @param {number} ms - Duration in milliseconds
   * @returns {string} Formatted duration string
   */
  formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes === 0) {
      return `${remainingSeconds} сек.`;
    }

    return `${minutes} мин. ${remainingSeconds} сек.`;
  }

  /**
   * Get grade based on percentage
   * @param {number} percentage - Score percentage
   * @returns {Object} Grade info
   */
  getGrade(percentage) {
    if (percentage >= 90) {
      return { label: 'Отлично', emoji: '🏆', level: 'excellent' };
    } else if (percentage >= 80) {
      return { label: 'Хорошо', emoji: '🎉', level: 'good' };
    } else if (percentage >= 70) {
      return { label: 'Удовлетворительно', emoji: '👍', level: 'satisfactory' };
    } else if (percentage >= 50) {
      return { label: 'Требуется практика', emoji: '📚', level: 'needsPractice' };
    } else {
      return { label: 'Нужно больше заниматься', emoji: '💪', level: 'poor' };
    }
  }

  /**
   * Format results for display
   * @param {Object} results - Results from calculateResults
   * @param {number} ticketNumber - Ticket number
   * @returns {string} Formatted message
   */
  formatResultsMessage(results, ticketNumber) {
    const { 
      totalQuestions, 
      correctAnswers, 
      incorrectAnswers, 
      percentage, 
      timeSpent, 
      grade, 
      passed 
    } = results;

    const passedEmoji = passed ? '✅' : '❌';
    const passedText = passed ? 'СДАНО' : 'НЕ СДАНО';

    const progressBar = this.createProgressBar(percentage);

    let message = `📋 *Билет ${ticketNumber} завершён!*\n\n`;
    message += `${passedEmoji} *Результат: ${passedText}*\n\n`;
    message += `${grade.emoji} *Оценка:* ${grade.label}\n\n`;
    message += `📊 *Статистика:*\n`;
    message += `${progressBar} ${percentage}%\n\n`;
    message += `✅ Правильных: ${correctAnswers}/${totalQuestions}\n`;
    message += `❌ Неправильных: ${incorrectAnswers}/${totalQuestions}\n`;
    message += `⏱ Время: ${timeSpent}\n`;

    if (!passed) {
      message += `\n💡 *Совет:* Для сдачи экзамена необходимо правильно ответить минимум на 90% вопросов.`;
    }

    return message;
  }

  /**
   * Create a visual progress bar
   * @param {number} percentage - Percentage to display
   * @returns {string}
   */
  createProgressBar(percentage) {
    const filled = Math.round(percentage / 10);
    const empty = 10 - filled;
    return '▓'.repeat(filled) + '░'.repeat(empty);
  }

  /**
   * Get inline keyboard for results screen
   * @param {number} ticketNumber - Current ticket number
   * @returns {Array} Inline keyboard buttons
   */
  getResultsKeyboard(ticketNumber) {
    return [
      [
        { text: '🔄 Пройти билет заново', callback_data: `restart_ticket_${ticketNumber}` }
      ],
      [
        { text: '📋 Выбрать другой билет', callback_data: 'select_ticket' }
      ],
      [
        { text: '🏠 В начало', callback_data: 'go_home' }
      ]
    ];
  }

  /**
   * Format detailed answer review
   * @param {Array} answers - Array of answer objects
   * @returns {string}
   */
  formatAnswerReview(answers) {
    let review = '📝 *Обзор ответов:*\n\n';
    
    answers.forEach((answer, index) => {
      const emoji = answer.isCorrect ? '✅' : '❌';
      review += `${index + 1}. ${emoji}\n`;
    });

    return review;
  }

  /**
   * Get comparison stats
   * @param {Object} currentResults - Current session results
   * @param {Object} previousResults - Previous session results (if any)
   * @returns {Object|null} Comparison data or null
   */
  compareResults(currentResults, previousResults) {
    if (!previousResults) {
      return null;
    }

    const improvement = currentResults.percentage - previousResults.percentage;
    const timeImprovement = previousResults.timeSpentMs - currentResults.timeSpentMs;

    return {
      scoreChange: improvement,
      scoreChangeText: improvement > 0 ? `+${improvement}%` : `${improvement}%`,
      timeChange: timeImprovement,
      improved: improvement > 0
    };
  }

  /**
   * Format short progress update
   * @param {number} current - Current question number
   * @param {number} total - Total questions
   * @param {number} correct - Correct answers so far
   * @returns {string}
   */
  formatProgressUpdate(current, total, correct) {
    const percentage = current > 0 ? Math.round((correct / current) * 100) : 0;
    return `📊 ${current}/${total} | ✅ ${correct} (${percentage}%)`;
  }
}

// Export singleton instance
module.exports = new Statistics();
