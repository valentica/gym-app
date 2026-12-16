# Gym · Fuerza

App web personal (PWA) para registrar entrenamiento de fuerza desde el móvil. Funciona sin conexión y guarda todos los datos en el propio dispositivo (IndexedDB); no hay servidor ni cuentas.

- Rutinas editables (plantillas PPL y Torso/Pierna incluidas) y cambios sobre la marcha durante el entreno.
- Registro por serie: peso, reps, RIR opcional, calentamientos; muestra lo que hiciste la última vez.
- Temporizador de descanso con pitido y vibración; pantalla siempre encendida durante la sesión.
- Progreso: 1RM estimado, récords, volumen semanal por músculo, frecuencia, adherencia, tonelaje.
- Peso corporal y fotos de progreso con comparación lado a lado.
- Importación de CSV de Liftoff, Strong y Hevy. Copia de seguridad en JSON.
- Análisis con IA bajo demanda: copiar un resumen para pegar en Claude, o usar tu propia API key.

## Desarrollo

```bash
npm install
npm run dev
npm run build   # salida en dist/
```

Se publica en GitHub Pages con la acción `.github/workflows/deploy.yml` en cada push a `main`.
