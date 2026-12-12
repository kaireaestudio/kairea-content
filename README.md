# Kairea Content

Calendario de contenidos de Kairea Estudio. Kairea planifica y sube las publicaciones de cada cliente; cada cliente entra a su espacio privado para revisarlas, comentar, pedir cambios o aprobar, y para enviar archivos a Kairea.

**Tecnología:** Next.js 15 (TypeScript) · Supabase (base de datos, acceso y archivos) · Vercel.

## Qué hace

**Panel de Kairea (`/panel`)**
- Desplegable de clientes con buscador y filtro por red (Instagram, Facebook, TikTok, LinkedIn, Blog).
- Calendario mensual (agenda por días en el móvil) con todas las publicaciones o solo las de un cliente.
- Crear y editar publicaciones: imágenes o vídeos, fecha, hora, redes, formato, estado y copy.
- Ficha de cliente: datos, redes, accesos a las redes (contraseñas cifradas con Supabase Vault) e invitación por email.
- Archivos y comentarios que envían los clientes, con aviso de novedades.

**Espacio del cliente (`/espacio`)**
- Calendario solo con sus publicaciones (los borradores no se ven).
- Ficha de cada publicación: puede comentar, pedir cambios o aprobar. No hay descargas.
- «Mis archivos»: sube lo que quiera (logos, tipografías, PDFs…) y deja comentarios con fecha y hora.

## Seguridad
- Cada tabla tiene Row Level Security: un cliente solo puede leer lo suyo, también a nivel de base de datos y de archivos.
- Si una publicación aprobada se modifica, vuelve sola a «Pendiente de revisión».
- La aprobación solo se registra cuando el cliente pulsa «Aprobar» (queda quién y cuándo).
- La clave `service_role` solo se usa en el servidor (`/api/invite`).

## Puesta en marcha
Ver **[PUESTA-EN-MARCHA.md](PUESTA-EN-MARCHA.md)**.

## Desarrollo local
```bash
cp .env.example .env.local   # y rellenar
npm install
npm run dev
```
