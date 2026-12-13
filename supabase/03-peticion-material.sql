-- =====================================================================
-- KAIREA CONTENT · Petición de material al cliente en cada publicación
-- (p. ej. "Necesito 3 fotos del local" o "Pásame el precio de la oferta")
-- Ejecutar una vez en Supabase > SQL Editor.
-- =====================================================================
alter table public.posts add column if not exists client_request text not null default '';
