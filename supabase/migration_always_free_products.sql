-- „Винаги безплатни продукти“ за инфлуенсър (отметка в Edit на инфлуенсъра).
-- Изпълни в: Supabase Dashboard → SQL Editor
--
-- Включено → всяка заявена бройка е безплатна, без заключване по интервал и без
-- условието за поръчка/кликове за втори безплатен продукт.
-- Докато миграцията не е пусната, отметката не се показва.
ALTER TABLE influencers ADD COLUMN IF NOT EXISTS always_free_products BOOLEAN NOT NULL DEFAULT FALSE;
