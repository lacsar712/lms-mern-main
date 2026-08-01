/**
 * MongoDB connection bootstrap.
 *
 * Connects via Mongoose with strict query mode enabled (rejects fields not
 * declared on the schema in queries) and registers connection-level event
 * listeners for observability. A failure to connect at startup is fatal:
 * we exit with code 1 so the process manager (Render, PM2, Docker) restarts
 * the container instead of serving traffic against a dead database.
 *
 * Index management:
 *  - In every non-production environment `autoIndex` is left on (Mongoose
 *    builds schema indexes automatically on connect).
 *  - In production `autoIndex` is off (building indexes on first boot under
 *    load is unsafe), but we explicitly call `syncIndexes()` on the models
 *    that carry a hard, race-safety-critical unique constraint so the
 *    index is guaranteed to exist after deploy. This mirrors the Mongoose
 *    recommended production pattern without introducing a migration tool.
 */

import mongoose from 'mongoose';

import { LessonNote } from '../models/LessonNote.model.js';
import { logger } from '../utils/logger.js';
import { env } from './env.js';

mongoose.set('strictQuery', true);

const redactUri = (uri) => uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@');

/**
 * Models whose indexes MUST be present for correctness (e.g. compound
 * unique indexes that prevent duplicate documents under concurrent
 * writes). We sync these explicitly after connect in production where
 * `autoIndex` is disabled.
 */
const CRITICAL_INDEX_MODELS = [LessonNote];

const syncCriticalIndexes = async () => {
  await Promise.all(
    CRITICAL_INDEX_MODELS.map(async (model) => {
      try {
        await model.syncIndexes();
        logger.info(`[db] Indexes synced for ${model.modelName}.`);
      } catch (err) {
        logger.error(
          { err: err.message, model: model.modelName },
          '[db] Failed to sync indexes.',
        );
      }
    }),
  );
};

export async function connectDB() {
  try {
    const conn = await mongoose.connect(env.MONGO_URI, {
      serverSelectionTimeoutMS: 10_000,
      autoIndex: !env.isProd,
    });

    logger.info(
      { host: conn.connection.host, db: conn.connection.name },
      '[db] MongoDB connected.',
    );

    // In production autoIndex is off, so explicitly ensure the
    // correctness-critical indexes (e.g. the unique upsert index on
    // lessonnotes) exist before serving traffic. In non-production
    // autoIndex already built them, but running syncIndexes there too is
    // harmless and keeps dev/prod behaviour consistent.
    await syncCriticalIndexes();

    mongoose.connection.on('disconnected', () => {
      logger.warn('[db] MongoDB disconnected.');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('[db] MongoDB reconnected.');
    });

    mongoose.connection.on('error', (err) => {
      logger.error({ err: err.message }, '[db] MongoDB error.');
    });

    return conn;
  } catch (err) {
    logger.fatal(
      { uri: redactUri(env.MONGO_URI), err: err.message },
      '[db] Failed to connect to MongoDB.',
    );
    process.exit(1);
  }
}

export default connectDB;
