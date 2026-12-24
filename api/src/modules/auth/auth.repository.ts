import type { PoolClient, QueryResultRow } from "pg";
import { pool, withTransaction } from "../../db/pool.js";

export interface UserRecord extends QueryResultRow {
  id: string;
  email: string;
  display_name: string | null;
  currency_code: string;
  timezone: string;
  created_at: Date;
}

export interface UserWithPasswordRecord extends UserRecord {
  password_hash: string;
}

interface RefreshSessionRecord extends QueryResultRow {
  id: string;
  user_id: string;
  family_id: string;
  revoked_at: Date | null;
  is_unexpired: boolean;
}

interface NewUser {
  email: string;
  passwordHash: string;
  currencyCode: string;
  timezone: string;
  displayName: string | null;
}

export interface ProfileUpdate {
  timezone?: string;
  displayName?: string;
}

export type RotationResult =
  | { kind: "rotated"; userId: string }
  | { kind: "invalid" }
  | { kind: "reuse_detected" };

export class AuthRepository {
  async findUserByEmail(email: string): Promise<UserWithPasswordRecord | null> {
    const result = await pool.query<UserWithPasswordRecord>(
      `SELECT id, email, display_name, password_hash, currency_code, timezone, created_at
       FROM users
       WHERE email = $1`,
      [email],
    );
    return result.rows[0] ?? null;
  }

  async findUserById(userId: string): Promise<UserRecord | null> {
    const result = await pool.query<UserRecord>(
      `SELECT id, email, display_name, currency_code, timezone, created_at
       FROM users
       WHERE id = $1`,
      [userId],
    );
    return result.rows[0] ?? null;
  }

  async createUserWithRefreshSession(
    user: NewUser,
    familyId: string,
    tokenHash: Buffer,
    ttlDays: number,
  ): Promise<UserRecord> {
    return withTransaction(async (client) => {
      const result = await client.query<UserRecord>(
        `INSERT INTO users (email, password_hash, currency_code, timezone, display_name)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, email, display_name, currency_code, timezone, created_at`,
        [user.email, user.passwordHash, user.currencyCode, user.timezone, user.displayName],
      );
      const createdUser = result.rows[0];
      if (!createdUser) {
        throw new Error("User insert returned no row");
      }

      await this.insertRefreshSession(
        client,
        createdUser.id,
        familyId,
        null,
        tokenHash,
        ttlDays,
      );
      return createdUser;
    });
  }

  async createRefreshSession(
    userId: string,
    familyId: string,
    tokenHash: Buffer,
    ttlDays: number,
  ): Promise<void> {
    await withTransaction((client) =>
      this.insertRefreshSession(client, userId, familyId, null, tokenHash, ttlDays)
    );
  }

  async rotateRefreshSession(
    currentTokenHash: Buffer,
    nextTokenHash: Buffer,
    ttlDays: number,
  ): Promise<RotationResult> {
    return withTransaction(async (client) => {
      const familyLookup = await client.query<{ family_id: string } & QueryResultRow>(
        `SELECT family_id
         FROM refresh_sessions
         WHERE token_hash = $1`,
        [currentTokenHash],
      );
      const familyId = familyLookup.rows[0]?.family_id;
      if (!familyId) {
        return { kind: "invalid" };
      }

      await this.lockFamily(client, familyId);

      const sessionResult = await client.query<RefreshSessionRecord>(
        `SELECT id, user_id, family_id, revoked_at, expires_at > NOW() AS is_unexpired
         FROM refresh_sessions
         WHERE token_hash = $1 AND family_id = $2
         FOR UPDATE`,
        [currentTokenHash, familyId],
      );
      const session = sessionResult.rows[0];
      if (!session) {
        return { kind: "invalid" };
      }

      if (session.revoked_at !== null) {
        await this.revokeFamily(client, familyId, "reuse_detected");
        return { kind: "reuse_detected" };
      }

      if (!session.is_unexpired) {
        return { kind: "invalid" };
      }

      const revoked = await client.query(
        `UPDATE refresh_sessions
         SET last_used_at = NOW(), revoked_at = NOW(), revoke_reason = 'rotated'
         WHERE id = $1 AND revoked_at IS NULL`,
        [session.id],
      );
      if (revoked.rowCount !== 1) {
        await this.revokeFamily(client, familyId, "reuse_detected");
        return { kind: "reuse_detected" };
      }

      await this.insertRefreshSession(
        client,
        session.user_id,
        familyId,
        session.id,
        nextTokenHash,
        ttlDays,
      );
      return { kind: "rotated", userId: session.user_id };
    });
  }

  async revokeRefreshFamilyByToken(tokenHash: Buffer): Promise<void> {
    await withTransaction(async (client) => {
      const familyLookup = await client.query<{ family_id: string } & QueryResultRow>(
        `SELECT family_id
         FROM refresh_sessions
         WHERE token_hash = $1`,
        [tokenHash],
      );
      const familyId = familyLookup.rows[0]?.family_id;
      if (!familyId) {
        return;
      }

      await this.lockFamily(client, familyId);
      const sessionResult = await client.query<RefreshSessionRecord>(
        `SELECT id, user_id, family_id, revoked_at, expires_at > NOW() AS is_unexpired
         FROM refresh_sessions
         WHERE token_hash = $1 AND family_id = $2
         FOR UPDATE`,
        [tokenHash, familyId],
      );
      if (!sessionResult.rows[0]) {
        return;
      }

      await client.query(
        `UPDATE refresh_sessions
         SET revoked_at = NOW(), revoke_reason = 'logout'
         WHERE family_id = $1 AND revoked_at IS NULL`,
        [familyId],
      );
    });
  }

  async updateProfile(userId: string, update: ProfileUpdate): Promise<UserRecord | null> {
    const result = await pool.query<UserRecord>(
      `UPDATE users
       SET timezone = COALESCE($2, timezone),
           display_name = COALESCE($3, display_name)
       WHERE id = $1
       RETURNING id, email, display_name, currency_code, timezone, created_at`,
      [userId, update.timezone ?? null, update.displayName ?? null],
    );
    return result.rows[0] ?? null;
  }

  private async lockFamily(client: PoolClient, familyId: string): Promise<void> {
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [familyId],
    );
  }

  private async revokeFamily(
    client: PoolClient,
    familyId: string,
    reason: "reuse_detected",
  ): Promise<void> {
    await client.query(
      `UPDATE refresh_sessions
       SET revoked_at = COALESCE(revoked_at, NOW()), revoke_reason = $2
       WHERE family_id = $1`,
      [familyId, reason],
    );
  }

  private async insertRefreshSession(
    client: PoolClient,
    userId: string,
    familyId: string,
    parentSessionId: string | null,
    tokenHash: Buffer,
    ttlDays: number,
  ): Promise<void> {
    await client.query(
      `INSERT INTO refresh_sessions
        (user_id, family_id, parent_session_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, NOW() + ($5::integer * INTERVAL '1 day'))`,
      [userId, familyId, parentSessionId, tokenHash, ttlDays],
    );
  }
}

export const authRepository = new AuthRepository();
