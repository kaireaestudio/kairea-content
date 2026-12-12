# Puesta en marcha · Kairea Content

Sigue los pasos en orden. Cada uno lleva unos minutos.

---

## 1. Supabase: crear la base de datos

1. Entra en <https://supabase.com/dashboard> y pulsa **New project**.
   - Nombre: `kairea-content`
   - Región: **Central EU (Frankfurt)** o **West EU (Paris)**
   - Contraseña de la base de datos: genera una y guárdala en tu gestor de contraseñas.
2. Cuando termine de crearse, ve a **SQL Editor** → **New query**.
3. Copia **todo** el contenido del archivo [`supabase/schema.sql`](supabase/schema.sql), pégalo y pulsa **Run**. Tiene que decir *Success*.

## 2. Supabase: ajustes de acceso

En **Authentication**:

1. **Sign In / Providers → Email**: deja Email activado y **desactiva "Allow new users to sign up"**. Así solo entra quien tú invites.
2. **URL Configuration**:
   - *Site URL*: la dirección de Vercel (la tendrás en el paso 4; de momento puedes dejarla y volver luego).
   - *Redirect URLs*: añade `https://TU-DIRECCION/**`.
3. **Emails → Templates**: cambia el enlace de dos plantillas para que funcionen con la app.
   - **Invite user**: sustituye el enlace por
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/crear-contrasena`
   - **Reset password**: sustituye el enlace por
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/crear-contrasena`
   - Puedes traducir los textos al castellano. Por ejemplo, en *Invite user*: «Kairea te ha invitado a tu calendario de contenidos. Pulsa aquí para crear tu contraseña».

> Los emails de Supabase gratuitos tienen límite (unos pocos por hora). Para trabajar con muchos clientes conviene conectar un SMTP propio (por ejemplo Resend o el correo de tu dominio) en **Project Settings → Authentication → SMTP**.

## 3. GitHub

El código está en el repositorio `kaireaestudio/kairea-content`.

## 4. Vercel

1. En <https://vercel.com/new> elige **Import** del repositorio `kairea-content`.
2. Antes de pulsar Deploy, abre **Environment Variables** y añade estas cuatro (los valores están en Supabase → **Project Settings → API**):

| Nombre | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | *Project URL* |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave *anon public* |
| `SUPABASE_SERVICE_ROLE_KEY` | clave *service_role* (secreta: solo aquí) |
| `NEXT_PUBLIC_SITE_URL` | la dirección final, p. ej. `https://kairea-content.vercel.app` |

3. Pulsa **Deploy**. Cuando acabe, copia la dirección y ponla en Supabase (paso 2.2) como *Site URL* y en *Redirect URLs*.

## 5. Tu usuario de Kairea (administradora)

1. En Supabase → **Authentication → Users** → **Add user → Create new user**: tu email y una contraseña. Marca *Auto confirm user*.
2. En **SQL Editor**, ejecuta (con tu email):
   ```sql
   update public.profiles set role = 'admin' where email = 'tu@email.com';
   ```
3. Entra en la web con ese email y contraseña. Verás el panel de Kairea.

## 6. Primer cliente

1. En el panel: desplegable de clientes → **+ Nuevo cliente** (p. ej. Fundación City Cat Málaga), marca sus redes y guarda.
2. Abre **Ficha del cliente** → *Invitar al cliente* → escribe su email → **Enviar invitación**.
3. El cliente recibe el email, crea su contraseña y entra directamente a su espacio.

## 7. Comprobaciones

- [ ] Con tu usuario ves todos los clientes.
- [ ] Con un usuario de prueba del cliente solo ves ese cliente y no ves los borradores.
- [ ] Una publicación aprobada que editas vuelve a «Pendiente de revisión».
- [ ] El cliente sube un archivo y a ti te aparece marcado en naranja; lo puedes descargar.
- [ ] Desde el móvil el calendario se ve como agenda.

---

### Límites a tener en cuenta
- En el plan gratuito de Supabase cada archivo puede pesar hasta **50 MB** y hay 1 GB de almacenamiento en total. Para vídeos pesados, plan Pro.
- Nadie puede impedir una captura de pantalla. Lo que sí está garantizado es que el cliente no tiene botón de descarga y solo recibe enlaces temporales (1 hora) de sus propias publicaciones.
