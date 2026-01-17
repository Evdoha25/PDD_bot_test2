# PDD Practice Bot - Telegram Bot for Driving Rules Practice

A Telegram bot that helps users practice for the Russian driving theory exam (PDD) through interactive ticket-based testing.

## Features

- **40 Exam Tickets**: Each ticket contains 20 questions just like the real exam
- **Interactive Testing**: Answer questions using inline buttons
- **Immediate Feedback**: Get instant feedback on each answer
- **Progress Tracking**: Visual progress bar shows your position in the ticket
- **Results & Statistics**: Detailed results after completing each ticket
- **Session Management**: Sessions persist for 30 minutes of inactivity
- **Image Support**: Questions can include images for visual context
- **High Performance**: Supports 2,000-3,000 concurrent users with clustering

## Quick Start

### Prerequisites

- Node.js 18 or higher
- A Telegram Bot Token (get one from [@BotFather](https://t.me/botfather))

### Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd pdd-bot
```

2. Install dependencies:
```bash
npm install
```

3. Set up environment variables:
```bash
cp .env.example .env
# Edit .env and add your BOT_TOKEN
```

4. Add your questions to `pdd_questions.json` (sample provided)

5. Add question images to the `images/` directory (optional)

### Running the Bot

**Development mode** (single process):
```bash
npm run dev
```

**Production mode** (with clustering):
```bash
npm start
```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `BOT_TOKEN` | Telegram Bot API token (required) | - |
| `TELEGRAM_BOT_TOKEN` | Alternative name for bot token | - |
| `PORT` | Health check server port | 3000 |
| `POLLING` | Enable/disable polling mode | true |

### Questions Data Format

Questions are stored in `pdd_questions.json`. Each question has the following structure:

```json
{
  "ticketNumber": 1,
  "questionNumber": 1,
  "text": "Question text in Russian",
  "options": [
    "Option 1",
    "Option 2",
    "Option 3"
  ],
  "correctAnswer": 0,
  "image": "1_1.jpg"
}
```

- `ticketNumber`: Ticket number (1-40)
- `questionNumber`: Question number within the ticket (1-20)
- `text`: The question text
- `options`: Array of answer options (2-5 options)
- `correctAnswer`: Zero-based index of the correct answer
- `image`: Optional image filename (stored in `images/` directory)

### Image Naming Convention

Images should be named as `{ticketNumber}_{questionNumber}.{ext}`:
- `1_1.jpg` - Ticket 1, Question 1
- `2_5.png` - Ticket 2, Question 5

Supported formats: `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`

## Architecture

```
pdd-bot/
├── bot.js                    # Main bot application
├── cluster.js               # Clustering setup for production
├── package.json
├── pdd_questions.json       # Questions database
├── images/                  # Question images
├── src/
│   ├── sessionManager.js    # User session handling (LRU cache)
│   ├── questionService.js   # Question retrieval and formatting
│   ├── imageService.js      # Image loading and caching
│   └── statistics.js        # Results calculation
└── utils/
    └── cache.js            # LRU cache implementation
```

### Session Management

- Sessions are stored in memory using an LRU cache
- Maximum 5,000 concurrent sessions
- Sessions expire after 30 minutes of inactivity
- Automatic cleanup runs every 5 minutes

### Performance

- Clustering: Up to 4 worker processes
- Memory usage: ~70-100MB per worker
- Response time: < 2 seconds for all interactions
- Concurrent users: 2,000-3,000

## Bot Commands

| Command | Description |
|---------|-------------|
| `/start` | Start the bot and show welcome message |
| `/help` | Show help and instructions |
| `/stats` | Display bot statistics |
| `/cancel` | Cancel the current ticket |

## User Flow

1. User sends `/start`
2. Bot displays welcome message with "Select Ticket" button
3. User selects a ticket (1-40) using keyboard buttons
4. Bot sends questions one by one with answer options
5. User clicks on an answer button
6. Bot shows feedback via popup notification
7. After 20 questions, bot displays results with score and grade

## Grading System

| Score | Grade | Exam Status |
|-------|-------|-------------|
| 90-100% | Excellent 🏆 | Passed |
| 80-89% | Good 🎉 | - |
| 70-79% | Satisfactory 👍 | - |
| 50-69% | Needs Practice 📚 | - |
| 0-49% | Needs More Study 💪 | - |

## Health Check

The bot exposes a health check endpoint:

```
GET http://localhost:3000/health
```

Returns:
```json
{
  "status": "ok",
  "uptime": 3600,
  "memory": {...},
  "sessions": {...},
  "questions": {...},
  "images": {...}
}
```

## Deployment

### Using PM2

```bash
# Install PM2
npm install -g pm2

# Start the bot
pm2 start cluster.js --name pdd-bot

# View logs
pm2 logs pdd-bot

# Restart
pm2 restart pdd-bot
```

### Using Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

### Server Requirements

- **Minimum**: 2 CPU cores, 2GB RAM
- **Recommended**: 4 CPU cores, 4GB RAM
- SSD storage for faster image access

## Rate Limiting

- Maximum 60 requests per minute per user
- Graceful handling with user-friendly messages

## Error Handling

- Automatic worker restart on crash (max 10 restarts per minute)
- Graceful shutdown on SIGINT/SIGTERM
- Polling reconnection on network errors
- Session recovery not implemented (users restart their tickets)

## Adding More Questions

To add all 40 tickets with 20 questions each:

1. Prepare your questions in the JSON format shown above
2. Add them to `pdd_questions.json`
3. Add corresponding images to the `images/` directory
4. Restart the bot

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## Support

For issues and questions, please open a GitHub issue.
