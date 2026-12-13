const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const movieRoutes = require('./routes/movie.routes');
const authRoutes = require('./routes/auth.routes');
const adminRoutes = require('./routes/admin.routes');
const telemetryRoutes = require('./routes/telemetry.routes');
const adsRoutes = require('./routes/ads.routes');
const sitemapRoutes = require('./routes/sitemap.routes');
const path = require('path');
const performanceMiddleware = require('./middlewares/performance');
const errorMiddleware = require('./middlewares/error');

const app = express();

// Register compression middleware early to compress all text/JSON responses
app.use(compression());

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:5174",
  "http://127.0.0.1:5174",
  "https://movigenix.vercel.app/"
];

// Add custom CORS origin from env (e.g. your main Vercel production URL)
if (process.env.CORS_ORIGIN) {
  process.env.CORS_ORIGIN.split(",").forEach(o => allowedOrigins.push(o.trim()));
}

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) return callback(null, true);
    
    // Check exact match
    if (allowedOrigins.includes(origin)) return callback(null, true);

    // Allow any localhost/127.0.0.1 origin on any port during local development
    if (origin.match(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/)) return callback(null, true);
    
    // Allow any Vercel preview/production URL for your project
    if (origin.match(/^https:\/\/.*\.vercel\.app$/)) return callback(null, true);
    
    callback(new Error("Not allowed by CORS"));
  },
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());
app.use(performanceMiddleware);

// Keep-alive route to prevent cold starts on hosting providers like Render
app.get("/ping", (req, res) => {
  res.status(200).send("pong");
});

const features = require('./features');
app.get('/api/features', features.read);
app.use(features.enforce);

app.use('/api/watch-party', require('./party/routes'));
app.use('/api/movies', movieRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/telemetry', telemetryRoutes);
app.use('/api/ads', adsRoutes);
app.use('/', sitemapRoutes);
app.use('/uploads', express.static(path.join(__dirname, '../../uploads')));

// Global Error Handler
app.use(errorMiddleware);

module.exports = app;