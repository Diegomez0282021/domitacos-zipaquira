# Cuentas del personal y privacidad del acceso

## 1. Auditoría de las cuentas recibidas

Las credenciales compartidas corresponden a:

| Correo | Rol esperado |
| --- | --- |
| `superadmin@domitacos.co` | Superadministrador |
| `cocina@domitacos.co` | Taquero / cocina |
| `domicilios@domitacos.co` | Domiciliario |
| `mesero@domitacos.co` | Mesero |

**No se recibió una cuenta `admin@domitacos.co`.** La cuenta de
superadministrador sí puede abrir la vista de Administración, pero si se quiere
una cuenta exclusiva de administración hay que crearla en Supabase.

No es posible crear usuarios de Supabase desde este repositorio: el proyecto
solo contiene la llave pública del frontend y no tiene `SUPABASE_DB_URL` ni una
`service_role key`. La creación se hace desde el panel de Supabase o con la
Admin API usando una llave secreta que no debe vivir en el repo.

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

Si `admin@domitacos.co` no aparece, la cuenta no existe.

## 3. Crear la cuenta de administración

1. Entra a **Authentication → Users → Add user**.
2. Correo: `admin@domitacos.co`.
3. Contraseña: usa una contraseña fuerte y única (no reutilices
   `Temporal123!`). Guárdala en un gestor de contraseñas.
4. Activa **Auto Confirm User**.
5. En **SQL Editor**, asigna el rol:

```sql
update public.profiles p
set role = 'admin',
    full_name = coalesce(nullif(p.full_name, ''), 'Administración DomiTacos')
from auth.users u
where p.id = u.id
  and u.email = 'admin@domitacos.co';
```

6. Opcionalmente, enlaza la cuenta con la ficha de personal:

```sql
update public.staff s
set profile_id = p.id
from public.profiles p
join auth.users u on u.id = p.id
where u.email = 'admin@domitacos.co'
  and s.name = 'Valentina Ruiz';
```

> Repite el mismo procedimiento para cualquier cuenta nueva. El correo debe
> crearse primero en **Authentication → Users**.

## 4. Cuentas de cliente

Los clientes ya pueden crear su propia cuenta desde la tienda:

1. Abre **Mi cuenta** en la cabecera del cliente.
2. Pestaña **Crear cuenta**.
3. Nombre, correo y contraseña.

La cuenta se crea con el rol `client` por defecto mediante el trigger
`handle_new_user`. Si Supabase exige confirmar el correo, la app muestra el
aviso y el cliente podrá entrar después de confirmarlo.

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
- Activa confirmación de correo para las cuentas del personal.
- Revisa periódicamente la lista de usuarios y desactiva cuentas que ya no se
  usen.
- Rota cualquier credencial que se haya compartido por chat.
