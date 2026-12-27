import { sql } from 'drizzle-orm';
import { boolean, check, date, doublePrecision, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const id = () => uuid().primaryKey().defaultRandom();
const instant = () => timestamp({ withTimezone: true });
const timestamps = {
  createdAt: instant().notNull().defaultNow(),
  updatedAt: instant()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const userRole = pgEnum('user_role', ['user', 'admin']);
export const seatCategory = pgEnum('seat_category', ['standard', 'premium', 'recliner']);

export const users = pgTable('users', {
  id: id(),
  clerkId: text().notNull().unique(),
  name: text().notNull(),
  email: text().notNull(),
  imageUrl: text(),
  role: userRole().notNull().default('user'),
  ...timestamps,
});

export const movies = pgTable(
  'movies',
  {
    id: id(),
    tmdbId: integer().unique(),
    title: text().notNull(),
    overview: text().notNull().default(''),
    genres: text().array().notNull().default([]),
    runtime: integer().notNull(),
    language: text().notNull(),
    releaseDate: date({ mode: 'string' }).notNull(),
    rating: doublePrecision(),
    popularity: doublePrecision().notNull().default(0),
    // [{ name, character, imageUrl }]
    cast: jsonb().notNull().default([]),
    posterUrl: text(),
    backdropUrl: text(),
    trailerUrl: text(),
    isFeatured: boolean().notNull().default(false),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [
    index().on(table.releaseDate),
    check('movies_runtime_positive', sql`${table.runtime} > 0`),
    check('movies_rating_range', sql`${table.rating} between 0 and 10`),
  ],
);

export const cinemas = pgTable(
  'cinemas',
  {
    id: id(),
    name: text().notNull(),
    city: text().notNull(),
    address: text().notNull(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [index().on(table.city)],
);

export const screens = pgTable(
  'screens',
  {
    id: id(),
    cinemaId: uuid()
      .notNull()
      .references(() => cinemas.id, { onDelete: 'restrict' }),
    name: text().notNull(),
    isActive: boolean().notNull().default(true),
    ...timestamps,
  },
  (table) => [unique().on(table.cinemaId, table.name)],
);

export const seats = pgTable(
  'seats',
  {
    id: id(),
    screenId: uuid()
      .notNull()
      .references(() => screens.id, { onDelete: 'cascade' }),
    row: text().notNull(),
    number: integer().notNull(),
    category: seatCategory().notNull().default('standard'),
    ...timestamps,
  },
  (table) => [
    unique().on(table.screenId, table.row, table.number),
    check('seats_row_format', sql`${table.row} ~ '^[A-Z]{1,2}$'`),
    check('seats_number_positive', sql`${table.number} > 0`),
  ],
);
