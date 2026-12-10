import { test, expect } from '@playwright/test';

test.describe('Mis Tareas — Seguridad AES-256-GCM, Lockout Persistente y Resiliencia Offline/Nube', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.setOffline(false);
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('debería almacenar tareas y coordenadas GPS cifradas con AES-256-GCM en localStorage sin texto plano', async ({
    page,
  }) => {
    await page.getByPlaceholder('Ej: Nombre').fill('UserTest');
    await page.getByPlaceholder('Ej: 1234').fill('1234');
    await page.getByText('Crear y Abrir Cuaderno').click();
    await expect(page.getByText('Cuaderno de UserTest')).toBeVisible();

    await page.getByText('Crear Primera Tarea').click();
    await page.getByPlaceholder('Ej: Comprar café o revisar pendientes').fill('Cita médica confidencial');
    await page
      .getByPlaceholder('Detalles sobre lo que debes realizar...')
      .fill('Dirección privada 742');
    await page.getByText('Registrar ubicación actual').click();
    await expect(page.getByText(/-33\.4489,\s*-70\.6693/).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.getByText('Crear Tarea').click();
    await expect(page.getByText('Cita médica confidencial')).toBeVisible();

    // Inspeccionar almacenamiento persistido para comprobar cifrado autenticado en reposo
    const rawStorageEntry = await page.evaluate(() => {
      const taskKey = Object.keys(localStorage).find((k) => k.startsWith('@todo_tasks_v2_'));
      return taskKey ? localStorage.getItem(taskKey) : null;
    });

    expect(rawStorageEntry).not.toBeNull();
    expect(rawStorageEntry).not.toContain('Cita médica confidencial');
    expect(rawStorageEntry).not.toContain('Dirección privada 742');
    expect(rawStorageEntry).not.toContain('-33.4489');

    const envelope = JSON.parse(rawStorageEntry!);
    expect(envelope.v).toBe(1);
    expect(envelope.alg).toBe('AES-256-GCM');
    expect(typeof envelope.iv).toBe('string');
    expect(typeof envelope.ct).toBe('string');

    // Recargar y desbloquear verificando descifrado completo
    await page.reload();
    await page.getByPlaceholder('Ingresa 4 dígitos').fill('1234');
    await page.getByText('Desbloquear con PIN').click();
    await expect(page.getByText('Cita médica confidencial')).toBeVisible();
    await expect(page.getByText('Dirección privada 742')).toBeVisible();
  });

  test('debería mantener el bloqueo por intentos fallidos de PIN incluso después de recargar la aplicación', async ({
    page,
  }) => {
    await page.getByPlaceholder('Ej: Nombre').fill('UserTest');
    await page.getByPlaceholder('Ej: 1234').fill('1234');
    await page.getByText('Crear y Abrir Cuaderno').click();
    await expect(page.getByText('Cuaderno de UserTest')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Perfil seleccionado')).toBeVisible();

    const pinInput = page.getByPlaceholder('Ingresa 4 dígitos');
    const unlockBtn = page.getByText('Desbloquear con PIN');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await pinInput.fill('9999');
      await unlockBtn.click();
    }

    await expect(page.getByText(/Demasiados intentos fallidos/)).toBeVisible();

    // Simular cierre y reapertura de la aplicación recargando el navegador
    await page.reload();
    await pinInput.fill('1234');
    await unlockBtn.click();
    await expect(page.getByText(/Demasiados intentos fallidos/)).toBeVisible();
    await expect(page.getByText('Cuaderno de UserTest')).toBeHidden();
  });

  test('debería detectar pérdida/recuperación de red en CloudSyncModal y permitir crear tareas en modo offline', async ({
    page,
    context,
  }) => {
    await page.getByPlaceholder('Ej: Nombre').fill('UserTest');
    await page.getByPlaceholder('Ej: 1234').fill('1234');
    await page.getByText('Crear y Abrir Cuaderno').click();
    await expect(page.getByText('Cuaderno de UserTest')).toBeVisible();

    await page.getByLabel('Sincronización en la nube').click();
    await expect(page.getByText('Sincronización en la Nube')).toBeVisible();
    await expect(page.getByText('Conectado a internet (tiempo real activo)')).toBeVisible();

    // Simular caída total de conectividad
    await context.setOffline(true);
    await expect(page.getByText('Sin conexión — modo cifrado offline')).toBeVisible();

    const closeLocalBtn = page.getByText('Continuar solo local');
    if (await closeLocalBtn.isVisible()) {
      await closeLocalBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(page.getByText('Sincronización en la Nube')).toBeHidden();

    await page.getByText('Crear Primera Tarea').click();
    await page.getByPlaceholder('Ej: Comprar café o revisar pendientes').fill('Tarea creada sin conexión');
    await page.getByText('Crear Tarea').click();
    await expect(page.getByText('Tarea creada sin conexión')).toBeVisible();

    // Restaurar red y verificar recuperación en CloudSyncModal
    await context.setOffline(false);
    await page.getByLabel('Sincronización en la nube').click();
    await expect(page.getByText('Conectado a internet (tiempo real activo)')).toBeVisible();
  });
});
