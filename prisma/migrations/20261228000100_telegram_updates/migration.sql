-- Telegram updates the bot has already handled (see TelegramUpdate in schema.prisma).
CREATE TABLE "telegram_updates" (
    "update_id" BIGINT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_updates_pkey" PRIMARY KEY ("update_id")
);
