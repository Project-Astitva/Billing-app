/**
 * Runs in each test file before its imports are evaluated.
 * Points the app's Prisma client at the test database – or, when there is none, at an address
 * that can't exist, so no test can ever reach a real database by accident.
 */
const testUrl = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL = testUrl ?? "postgresql://no-test-database@invalid.invalid:5432/none";
