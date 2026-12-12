# Cuentas del personal y privacidad del acceso

## 1. Auditoría de las cuentas recibidas

Las credenciales compartidas corresponden a:

| Correo | Rol esperado |
| --- | --- |
| `superadmin@domitacos.co` | Superadministrador |
| `cocina@domitacos.co` | Taquero / cocina |
| `domicilios@domitacos.co` | Domiciliario |
| `mesero@domitacos.co` | Mesero |

En la base de producción **sí existe** `admin@domitacos.co` y su perfil ya tiene
rol `admin`. Sin embargo, no se recibió su contraseña y la contraseña por
defecto del resto del equipo (`Temporal123!`) no funciona para esa cuenta.

Por eso no hay que crear un usuario duplicado: hay que **restablecer la
contraseña** de la cuenta existente. El correo `admin@domitacos.co` no sirve
para recuperación automática (el dominio no recibe el enlace), así que el
restablecimiento debe hacerse desde Supabase.

## 2. Verificar qué cuentas existen

En **SQL Editor** de Supabase:

```sql
select
  u.email,
  p.role,
  p.full_name,
  u.email_confirmed_at,
  u.last_sign_in_at
from auth.users u
left join public.profiles p on p.id = u.id
order by u.email;
```

`admin@domitacos.co` debe aparecer con rol `admin`.

## 3. Restablecer la contraseña de administración

En **SQL Editor** de Supabase, ejecuta (reemplaza la contraseña por una fuerte y
única; no la guardes en el repositorio):

```sql
create extension if not exists pgcrypto;

update auth.users
set encrypted_password = crypt('TU_CONTRASEÑA_NUEVA', gen_salt('bf')),
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    updated_at = now()
where email = 'admin@domitacos.co';
```

Comprueba el perfil (debe seguir siendo `admin`):

```sql
select p.role, p.full_name
from public.profiles p
join auth.users u on u.id = p.id
where u.email = 'admin@domitacos.co';
```

Si el perfil no existiera:

```sql
insert into public.profiles (id, full_name, role)
select id, 'Administración DomiTacos', 'admin'
from auth.users
where email = 'admin@domitacos.co'
on conflict (id) do update set role = 'admin';
```

Opcionalmente, enlaza la cuenta con la ficha de personal:

```sql
update public.staff s
set profile_id = p.id
from public.profiles p
join auth.users u on u.id = p.id
where u.email = 'admin@domitacos.co'
  and s.name = 'Valentina Ruiz';
```

> Para cuentas nuevas, el correo debe crearse primero en
> **Authentication → Users** y luego asignar el rol desde **SQL Editor**.

## 4. Cuentas de cliente y del equipo

### Cuentas creadas desde “Crear cuenta”

Todas las cuentas que se registren desde el formulario público **“Crear
cuenta”** se crean con rol **`client`** por defecto, mediante el trigger
`handle_new_user`. Aunque la persona sea del equipo, si se registra por ese
formulario **no tendrá acceso a ningún panel interno** hasta que un
administrador cambie su rol en la base de datos.

### Cuentas creadas desde Administración → Equipo

El botón **Agregar al equipo** del panel administrativo **no crea usuarios de
Supabase ni credenciales de acceso**. Solo inserta una ficha en la tabla
`staff` (nombre, rol operativo, teléfono, turno y estado) para organizar el
roster.

Para que una persona pueda iniciar sesión:

1. Crear el usuario en **Supabase → Authentication → Users**.
2. Asignarle el rol en `profiles` desde **SQL Editor**.
3. Opcionalmente, enlazar su `profile_id` con su ficha de `staff`.

Así, un empleado que se registre por error desde el formulario público queda
como cliente y no puede entrar al panel.

## 5. Privacidad del login y de los roles

- La pantalla de acceso del equipo ya no lista cocina, mesas, domicilios,
  reportes ni roles.
- En producción (`VITE_DATA_MODE=supabase`), un visitante sin sesión solo ve
  **Mi cuenta**. No ve el selector de roles.
- El acceso del equipo está dentro del modal de cuenta como un enlace discreto:
  **Acceso para el equipo**.
- Una vez autenticado, el personal solo ve las vistas que su rol puede abrir.
- El modo demo local conserva el selector de roles para pruebas; **no debe
  publicarse en producción**.

## 6. Recomendaciones de seguridad

- Cambia las contraseñas `Temporal123!` por contraseñas únicas.
- No guardes contraseñas en el repositorio ni en capturas.
- Usa correos reales con buzón accesible para las cuentas del equipo; así
  funcionan la confirmación y la recuperación de contraseña.
- Activa confirmación de correo para las cuentas del personal.
- Revisa periódicamente la lista de usuarios y desactiva cuentas que ya no se
  usen.
- Rota cualquier credencial que se haya compartido por chat.
