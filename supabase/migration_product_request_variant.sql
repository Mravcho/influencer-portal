-- Избор на вариант (цвят, размер…) при заявка за продукт.
-- Изпълни в: Supabase Dashboard → SQL Editor
--
-- Докато миграцията не е пусната, инфлуенсърът не вижда избор на вариант;
-- админът пак може да избере варианта при създаване на поръчката.

-- Кой Shopify вариант е избран за заявката (празно = вариантът по подразбиране от каталога)
ALTER TABLE product_requests ADD COLUMN IF NOT EXISTS shopify_variant_id TEXT;
-- Името на варианта към момента на заявката (напр. „Лилав“) — за списъците и имейлите
ALTER TABLE product_requests ADD COLUMN IF NOT EXISTS variant_title TEXT;
-- Каталожната цена на избрания вариант — спрямо нея се смята отстъпката
ALTER TABLE product_requests ADD COLUMN IF NOT EXISTS variant_price NUMERIC(10,2);
