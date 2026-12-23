import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type Language = 'es' | 'en';
export type Theme = 'dark' | 'light';
export type TimeFormat = '12h' | '24h';
export type CompletionMode = 'timed' | 'simple';

const STORAGE_LANG_KEY = 'cadencegrid_lang';
const STORAGE_THEME_KEY = 'cadencegrid_theme';
const STORAGE_TIME_FORMAT_KEY = 'cadencegrid_time_format';
const STORAGE_COMPLETION_MODE_KEY = 'cadencegrid_completion_mode';

export const TRANSLATIONS = {
  es: {
    // Common
    appName: 'Rastreador de Eventos',
    cancel: 'Cancelar',
    close: 'Cerrar',
    save: 'Guardar',
    saving: 'Guardando...',
    working: 'Procesando...',
    edit: 'Editar',
    delete: 'Eliminar',
    copy: 'Copiar',
    copied: 'Copiado',
    remove: 'Quitar',
    all: 'Todos',
    loadingApp: 'Cargando Rastreador de Eventos...',
    closeDialog: 'Cerrar ventana',
    dismissNotice: 'Cerrar aviso',
    day: 'Día',
    days: 'días',
    daySingular: 'día',
    everyHours: (h: number) => `Cada ${h}h`,
    eventWord: (n: number) => (n === 1 ? 'evento' : 'eventos'),
    memberWord: (n: number) => (n === 1 ? 'miembro' : 'miembros'),
    defaultBoardTitle: 'Horario Semanal',
    numberedBoardTitle: (n: number) => `Horario ${n}`,

    // Theme, Language & Time Format controls
    themeLight: 'Modo claro',
    themeDark: 'Modo oscuro',
    switchToLight: 'Cambiar a modo claro',
    switchToDark: 'Cambiar a modo oscuro',
    languageLabel: 'Idioma',
    timeFormatLabel: 'Formato de hora',
    timeFormat12h: '12h',
    timeFormat24h: '24h',

    // AuthGate
    navGrid: 'Cuadrícula',
    navReminders: 'Recordatorios',
    navActivity: 'Actividad',
    navAnalytics: 'Análisis',
    signInGoogle: 'Iniciar sesión con Google',
    signingIn: 'Iniciando sesión...',
    openingGoogle: 'Abriendo Google Sign-In...',
    continueGoogle: 'Continuar con Google',
    authRequired: 'Requerido antes de ver o editar horarios',
    sharedInviteReady: 'Invitación a tablero compartido lista',
    heroTitle: 'Seguimiento secuencial de eventos en tiempo real',
    heroSubtitle:
      'Coordina horarios repetitivos cada 6, 8 horas o intervalos personalizados en una cuadrícula clara de varios días. Inicia sesión con Google para ver, completar y compartir tableros con tu familia o equipo.',
    featureGrid: 'Cuadrícula de 7 días por defecto',
    featureAlerts: 'Alertas y exportación .ics',
    featureAudit: 'Registro de actividad inmutable',
    featureAnalytics: 'Rachas y reporte CSV',
    sampleGridTitle: 'Cuadrícula de ejemplo (7 días)',
    sampleRemaining: '46 restantes en total',
    sampleLeftA: 'Evento A: 20 faltan',
    sampleLeftB: 'Evento B: 26 faltan',
    signInErrorFallback: 'Se canceló o bloqueó el inicio de sesión.',

    // Navigation Tabs & Toolbar
    tabSchedule: 'Horario',
    tabInventory: 'Inventario',
    tabAnalytics: 'Análisis',
    tabActivity: 'Actividad',
    newSeries: 'Nuevo evento',
    newSeriesShort: 'Nuevo',
    newItem: 'Nuevo artículo',
    newItemShort: 'Artículo',
    newBoard: 'Nuevo tablero',
    selectBoardLabel: 'Seleccionar tablero',
    preparingBoard: 'Preparando tu tablero...',
    linkSharingOn: 'enlace compartido activo',
    linkSharingOff: 'enlace compartido desactivado',
    enableAlerts: 'Activar alertas',
    alertsOn: 'Alertas activas',
    noBrowserPush: 'Sin notificaciones push',
    chimeOn: 'Sonido activo',
    chimeOff: 'Sonido apagado',
    chimeEnableTitle: 'Activar sonido de recordatorio',
    chimeMuteTitle: 'Silenciar sonido de recordatorio',
    shareLink: 'Compartir enlace',
    settings: 'Ajustes',
    signOut: 'Salir',
    summarySuffix: 'Resumen del horario',

    // CalendarGrid
    seriesOverviewTitle: (n: number) => `Eventos repetibles (${n})`,
    exportIcs: 'Exportar .ics',
    noSeriesYet: 'Aún no hay eventos repetibles en este tablero.',
    addFirstSeries: 'Agregar primer evento repetible',
    leftOfTotal: (left: number, total: number) => `${left} faltan de ${total}`,
    atTime: 'A la hora',
    minBefore: (m: number) => `${m}m antes`,
    editOrRename: (name: string) => `Editar o renombrar ${name}`,
    deleteSeriesAria: (name: string) => `Eliminar ${name}`,
    filterPlaceholder: 'Filtrar por serie o día...',
    filterAria: 'Filtrar ocurrencias programadas',
    showAllSeries: 'Ver todas las series',
    statusFilterAria: 'Filtrar por estado',
    statusAll: 'Todos',
    statusRemaining: 'Pendientes',
    statusCompleted: 'Completados',
    noMatchingEvents: 'Sin eventos coincidentes',
    doneLabel: 'Hecho',
    nextDueLabel: 'Siguiente',
    overdueLabel: 'Atrasado',
    dueLabel: 'Pendiente',
    savedCompletionsTitle: (n: number) => `Eventos completados guardados (${n})`,
    savedCompletionsSubtitle:
      'Conservados automáticamente al reprogramar la fecha u hora de inicio para no perder tu progreso.',
    savedCompletedAtLabel: 'Completado',
    savedOriginalLabel: 'Horario original',
    removeArchivedLabel: 'Quitar registro',
    clearArchiveLabel: 'Limpiar guardados',
    rescheduleReasonLabel: 'Reprogramación de inicio',
    clearArchiveConfirmTitle: '¿Limpiar eventos guardados?',
    clearArchiveConfirmDesc:
      'Se eliminarán de esta sección los registros archivados de eventos completados previamente. Esta acción no modifica las celdas actuales del tablero.',
    clearArchiveConfirmBtn: 'Limpiar lista',
    addSingleEventTitle: 'Agregar evento individual',
    addSingleEventOnDay: (day: number) => `Agregar evento al Día ${day}`,
    addSingleEventSeriesLabel: 'Serie',
    addSingleEventDateTimeLabel: 'Fecha y hora',
    addSingleEventConfirmBtn: 'Agregar evento',
    addSingleEventNeedSeries: 'Primero crea al menos una serie de eventos para agregar un evento individual.',
    deleteOccurrenceAria: (name: string) => `Eliminar evento ${name}`,
    deleteOccurrenceTitle: '¿Eliminar este evento?',
    deleteOccurrenceDesc: (name: string, time: string) =>
      `Se eliminará únicamente el evento "${name}" programado para ${time}. El resto de la serie seguirá intacto.`,
    deleteOccurrenceConfirm: 'Eliminar evento',
    occurrenceAddedToast: (name: string) => `Se agregó un evento de "${name}".`,
    occurrenceDeletedToast: (name: string) => `Se eliminó el evento de "${name}".`,
    seriesMetaCategoryLabel: 'Categoría',
    seriesMetaCategoryPlaceholder: 'ej. Operación, Revisión, Logística',
    seriesMetaPriorityLabel: 'Prioridad',
    seriesMetaPriorityOptions: {
      low: 'Baja',
      normal: 'Normal',
      high: 'Alta',
      critical: 'Crítica',
    } as Record<string, string>,
    seriesMetaResponsibleLabel: 'Responsable',
    seriesMetaResponsiblePlaceholder: 'ej. Ana, Equipo de turno',
    seriesMetaLocationLabel: 'Ubicación o enlace',
    seriesMetaLocationPlaceholder: 'ej. Sala B o https://...',
    seriesMetaDescriptionLabel: 'Descripción / Notas',
    seriesMetaDescriptionPlaceholder: 'Instrucciones, detalles o comentarios generales del evento repetible…',
    seriesDetailsBtn: 'Detalles',
    seriesDetailsAria: (name: string) => `Ver detalles y comentarios de ${name}`,
    seriesDetailsTitle: (name: string) => name,
    seriesDetailsScheduleLabel: 'Programación',
    seriesDetailsProgressLabel: 'Progreso',
    seriesDetailsNoMeta: 'Sin descripción adicional. Puedes editar este evento repetible para añadir categoría, responsable, ubicación o notas.',
    seriesCommentsTitle: (n: number) => `Comentarios (${n})`,
    seriesCommentsEmpty: 'Aún no hay comentarios en este evento repetible.',
    seriesCommentsPlaceholder: 'Escribe un comentario o nota…',
    seriesCommentsSendBtn: 'Comentar',
    seriesCommentDeleteAria: 'Eliminar comentario',
    seriesCommentAddedToast: 'Comentario agregado.',
    seriesCommentDeletedToast: 'Comentario eliminado.',
    seriesCommentErrEmpty: 'Escribe un comentario antes de enviar.',
    seriesConfigBtn: 'Configurar evento',
    addRepeatableBtn: 'Agregar evento repetible',

    // BottomCounterBar
    liveCountersAria: 'Contadores de eventos restantes en vivo',
    remainingCount: (n: number) => `${n} restantes`,
    ofTotal: (n: number) => `de ${n} en total`,
    noActiveSeries: 'Sin series activas',
    seriesComplete: 'Completado',
    seriesLeft: (n: number) => `${n} faltan`,
    counterDetailsOpen: 'Ver series',
    counterDetailsClose: 'Ocultar',
    counterMenuTitle: 'Desglose por serie',
    seriesCountShort: (n: number) => `${n} ${n === 1 ? 'serie' : 'series'}`,

    // SeriesModal
    newSeriesTitle: 'Nueva serie de eventos',
    editSeriesTitle: (name: string) => `Editar "${name}"`,
    seriesNameLabel: 'Nombre de la serie',
    seriesNamePlaceholder: 'ej. Dosis antibiótico, Control de hidratación',
    intervalLabel: 'Intervalo de repetición (horas)',
    durationLabel: 'Duración (días)',
    startDateTimeLabel: 'Fecha y hora de inicio',
    colorTagLabel: 'Color de etiqueta',
    smartReminderLabel: 'Alerta de recordatorio inteligente',
    notifyBeforeLabel: 'Avisar antes del evento:',
    offset0: 'A la hora programada',
    offset5: '5 minutos antes',
    offset10: '10 minutos antes',
    offset15: '15 minutos antes',
    offset30: '30 minutos antes',
    offset60: '1 hora antes',
    generatesPrefix: 'Genera',
    generatesSuffix: (n: number, h: number, d: number) =>
      `${n === 1 ? 'ocurrencia' : 'ocurrencias'} (cada ${h}h durante ${d} ${d === 1 ? 'día' : 'días'}).`,
    rescheduleWarning:
      'Cambiar el intervalo, la fecha de inicio o la duración regenerará las celdas de esta serie.',
    reschedulePreserveHint:
      'Los eventos ya marcados como completados en esta serie se guardarán en la sección "Eventos completados guardados" de este tablero.',
    shiftEntireBoardLabel: 'Ajustar todo el tablero retroactivamente',
    shiftEntireBoardHelp:
      'Desplaza la fecha y hora de inicio del tablero y de las demás series con la misma diferencia, conservando intactos los eventos completados.',
    createSeries: 'Crear serie',
    saveChanges: 'Guardar cambios',
    errNameRequired: 'Ingresa un nombre para esta serie de eventos.',
    errNameMax: (max: number) => `El nombre debe tener ${max} caracteres o menos.`,
    errIntervalRange: 'El intervalo debe estar entre 1 y 168 horas.',
    errDurationRange: 'La duración debe estar entre 1 y 31 días.',
    errStartRequired: 'Selecciona una fecha y hora de inicio.',
    errMaxCells: (est: number, max: number) =>
      `Este horario genera ${est} celdas (el máximo es ${max} por serie). Aumenta el intervalo o reduce la duración.`,
    colors: {
      '#2563eb': 'Cobalto',
      '#0d9488': 'Verde azulado',
      '#7c3aed': 'Violeta',
      '#d97706': 'Ámbar',
      '#e11d48': 'Rosa',
      '#059669': 'Esmeralda',
      '#4f46e5': 'Índigo',
      '#475569': 'Pizarra',
    } as Record<string, string>,

    // BoardSettingsModal
    boardSettingsTitle: 'Ajustes del tablero y uso compartido',
    shareLinkTitle: 'Enlace compartible del tablero',
    shareLinkHelp:
      'Cualquier persona con sesión iniciada en Google que tenga este enlace puede colaborar en tiempo real mientras esté activado.',
    shareUrlAria: 'URL compartible del tablero',
    boardNameLabel: 'Nombre del tablero',
    scheduleStartLabel: 'Inicio del horario',
    defaultWindowLabel: 'Ventana por defecto (días)',
    allowShareLabel: 'Permitir enlace compartido',
    allowShareHelp: 'Desactívalo para restringir el acceso solo a ti y los miembros actuales.',
    collaboratorsTitle: (n: number) => `Colaboradores (${n})`,
    roleOwner: 'Propietario',
    roleMember: 'Miembro',
    deleteBoard: 'Eliminar tablero',
    ownerOnlyNote: 'Solo el propietario puede editar los ajustes del tablero.',

    // ConfirmModals
    deleteSeriesTitle: (name: string) => `¿Eliminar "${name}"?`,
    deleteSeriesDesc:
      'Esto eliminará permanentemente la serie y todas sus ocurrencias programadas en este tablero. Se registrará en el historial de actividad.',
    deleteSeriesConfirm: 'Eliminar serie',
    deleteBoardTitle: (title: string) => `¿Eliminar el tablero "${title}"?`,
    deleteBoardDesc:
      'Esto eliminará permanentemente el tablero, sus series y todas las ocurrencias para todos los colaboradores.',
    deleteBoardConfirm: 'Eliminar tablero',

    // AnalyticsView
    analyticsTitle: 'Análisis de rachas y progreso',
    analyticsSubtitle: (mins: number) =>
      `El cumplimiento a tiempo refleja las marcas registradas dentro de ±${mins} minutos de la hora programada.`,
    analyticsEmpty:
      'Agrega al menos una serie de eventos para ver rachas de cumplimiento y progreso diario.',
    exportCsv: 'Exportar CSV',
    printPdf: 'Imprimir / PDF',
    kpiCompletion: 'Cumplimiento total',
    kpiDoneOf: (done: number, total: number) => `${done} de ${total} hechos`,
    kpiOnTime: 'Cumplimiento a tiempo',
    kpiWithin: (mins: number) => `dentro de ±${mins}m`,
    kpiBestStreak: 'Mayor racha',
    kpiConsecutive: 'eventos consecutivos',
    kpiRemaining: 'Eventos restantes',
    kpiAcrossSeries: (n: number) => `en ${n} ${n === 1 ? 'serie' : 'series'}`,
    completedShort: 'Completados',
    onTimeShort: 'A tiempo',
    currentStreakShort: 'Racha actual',
    bestShort: 'Mejor',

    // ActivityView
    activityTitle: 'Actividad y registro de auditoría',
    activitySubtitle:
      'Registro inmutable de quién completó, renombró o modificó elementos en este tablero.',
    activitySearchPlaceholder: 'Buscar usuario o evento...',
    activitySearchAria: 'Buscar en el registro de actividad',
    activityFilterAria: 'Filtrar actividad por tipo',
    activityAllActions: 'Todas las acciones',
    activityEmpty: 'Aún no hay entradas de actividad que coincidan.',
    justNow: 'Ahora mismo',
    actionLabels: {
      board_created: 'Tablero creado',
      board_updated: 'Tablero actualizado',
      series_created: 'Evento repetible agregado',
      series_renamed: 'Evento repetible renombrado',
      series_updated: 'Evento repetible actualizado',
      series_deleted: 'Evento repetible eliminado',
      series_comment_added: 'Comentario agregado',
      series_comment_deleted: 'Comentario eliminado',
      occurrence_completed: 'Completado',
      occurrence_unchecked: 'Reabierto',
      occurrence_created: 'Evento agregado',
      occurrence_rescheduled: 'Horario ajustado',
      occurrence_deleted: 'Evento eliminado',
      member_authorized: 'Acceso autorizado',
      member_revoked: 'Acceso revocado',
      access_denied: 'Solicitud rechazada',
      inventory_created: 'Artículo creado',
      inventory_updated: 'Inventario actualizado',
      inventory_deleted: 'Artículo eliminado',
      email_reminder_sent: 'Recordatorio por correo',
      owner_message_sent: 'Mensaje al propietario',
    },

    // Inventory
    inventoryTitle: 'Inventario del tablero',
    inventorySubtitle:
      'Controla cuánto necesitas, qué tienes en inventario, cuánto has usado y qué falta en tiempo real.',
    inventorySearchPlaceholder: 'Buscar artículo o categoría...',
    inventorySearchAria: 'Buscar en inventario',
    inventoryFilterAll: 'Todos',
    inventoryFilterMissing: 'Con faltante',
    inventoryFilterPending: 'Con pendientes',
    inventoryFilterLow: 'Stock bajo',
    inventoryKpiItems: 'Artículos',
    inventoryKpiUnits: 'En inventario',
    inventoryKpiNeeded: 'Total necesario',
    inventoryKpiMissing: 'Faltante',
    inventoryKpiUsed: 'Usados',
    inventoryKpiPending: 'Pendientes',
    inventoryKpiLowStock: 'Stock bajo',
    inventoryTotalNeededLabel: 'TOTAL NECESARIO',
    inventoryInStockLabel: 'EN INVENTARIO',
    inventoryMissingLabel: 'FALTANTE',
    inventoryUsedLabel: 'USADOS',
    inventoryQtyLabel: 'EN INVENTARIO',
    inventoryPendingLabel: 'Pendiente (opcional)',
    inventoryLowBadge: 'Stock bajo',
    inventoryLowStockHelp: 'Avisa como "Stock bajo" cuando EN INVENTARIO sea menor o igual a este valor.',
    inventoryMissingFormulaHint: 'Calculado automáticamente: TOTAL NECESARIO − (EN INVENTARIO + USADOS).',
    inventoryEmptyTitle: 'Aún no hay artículos en este tablero',
    inventoryEmptyDesc:
      'Comienza agregando los dos artículos predeterminados (ITEM 1 e ITEM 2) o crea uno personalizado.',
    inventoryInitDefaults: 'Crear ITEM 1 y ITEM 2',
    inventoryNoMatches: 'No hay artículos que coincidan con el filtro.',
    inventoryUpdatedBy: (name: string) => `Actualizado por ${name}`,
    inventoryNewTitle: 'Nuevo artículo',
    inventoryEditTitle: (name: string) => `Editar "${name}"`,
    inventoryNameLabel: 'Nombre del artículo',
    inventoryNamePlaceholder: 'ej. ITEM 1, Cajas médicas, Filtros',
    inventoryUnitLabel: 'Unidad (opcional)',
    inventoryUnitPlaceholder: 'ej. pcs, cajas, kg',
    inventoryCategoryLabel: 'Categoría (opcional)',
    inventoryCategoryPlaceholder: 'ej. Suministros, Equipo',
    inventoryMinStockLabel: 'Alerta de stock bajo (opcional)',
    inventoryMinStockPlaceholder: 'ej. 5',
    inventoryNotesLabel: 'Notas (opcional)',
    inventoryNotesPlaceholder: 'Detalles, proveedor o ubicación...',
    inventoryImageLabel: 'Imagen del artículo',
    inventoryImageUpload: 'Subir imagen',
    inventoryImageChange: 'Cambiar imagen',
    inventoryImageRemove: 'Quitar imagen',
    inventoryImageHint: 'JPG, PNG o WebP. Se optimiza automáticamente.',
    inventoryErrName: 'Ingresa un nombre para el artículo.',
    inventoryErrQty: 'Los valores numéricos deben estar entre 0 y 999,999.',
    inventoryDeleteTitle: (name: string) => `¿Eliminar "${name}"?`,
    inventoryDeleteDesc:
      'Se eliminará permanentemente este artículo y su imagen del inventario de este tablero.',
    inventoryDeleteConfirm: 'Eliminar artículo',
    inventoryCreatedToast: (name: string) => `Se agregó "${name}" al inventario.`,
    inventoryUpdatedToast: (name: string) => `Se actualizó "${name}".`,
    inventoryDeletedToast: (name: string) => `Se eliminó "${name}" del inventario.`,
    inventorySeededToast: 'Se agregaron ITEM 1 e ITEM 2 al inventario.',

    // Board Profile & Banner Media
    boardAppearanceTitle: 'Imagen de perfil y portada',
    boardProfileLabel: 'Foto de perfil',
    boardBannerLabel: 'Imagen de portada',
    uploadProfileBtn: 'Subir perfil',
    uploadBannerBtn: 'Subir portada',
    changeImageBtn: 'Cambiar',
    removeImageBtn: 'Quitar',
    boardMediaHint: 'JPG, PNG o WebP. Visible para todos los miembros autorizados del tablero.',
    boardMediaSavedToast: 'Imagen del tablero actualizada.',
    boardMediaRemovedToast: 'Imagen del tablero eliminada.',
    errImgType: 'Solo se admiten imágenes JPG, PNG o WebP.',
    errImgLarge: 'La imagen debe pesar 12 MB o menos.',
    errImgFailed: 'No se pudo procesar la imagen seleccionada.',
    boardBannerAlt: (title: string) => `Portada de ${title}`,
    boardProfileAlt: (title: string) => `Perfil de ${title}`,

    // Email Reminders & Owner Messaging
    tabBoardEmails: 'Correos',
    emailSectionTitle: 'Avisos por correo electrónico',
    emailSectionSubtitle:
      'Cada correo envía únicamente el recordatorio del siguiente evento e incluye un enlace directo para desuscribirse.',
    emailMySubscriptionTitle: 'Mi suscripción a recordatorios',
    emailSubscribedLabel: 'Suscrito a avisos por correo',
    emailUnsubscribedLabel: 'Desuscrito de avisos por correo',
    emailSubscribeBtn: 'Suscribirme',
    emailUnsubscribeBtn: 'Desuscribirme',
    emailSubscribedToast: 'Te suscribiste a los recordatorios por correo.',
    emailUnsubscribedToast: 'Te desuscribiste de los recordatorios por correo.',
    emailAutoUnsubSyncedToast: 'Tu desuscripción desde el correo fue sincronizada.',
    emailNextEventTitle: 'Próximo evento a recordar',
    emailNoUpcomingEvent: 'No hay eventos pendientes por programar en este tablero.',
    emailSendNowBtn: 'Enviar recordatorio del siguiente evento',
    emailSendingBtn: 'Enviando...',
    emailSentToast: (n: number) => `Recordatorio del siguiente evento enviado a ${n} ${n === 1 ? 'cuenta' : 'cuentas'}.`,
    emailNoSubscribedToast: 'No hay cuentas suscritas para recibir correos.',
    emailSmtpMissingNotice:
      'El envío real por correo requiere configurar las variables SMTP en Secrets del servidor. Las suscripciones y mensajes ya se guardan en tiempo real.',
    emailRecipientsTitle: 'Cuentas autorizadas y estado de correo',
    emailStatusSubscribed: 'Suscrito',
    emailStatusUnsubscribed: 'Desuscrito',
    emailLeadTitle: 'Anticipación del envío por correo',
    emailLeadHelp:
      'Configura cuánto tiempo antes del siguiente evento se envía el recordatorio por correo para este tablero.',
    emailLeadCustomOption: 'Personalizado (minutos)',
    emailLeadCustomMinutesLabel: 'Minutos antes (0–10080)',
    emailLeadSaveBtn: 'Guardar tiempo',
    emailLeadSavedToast: (label: string) => `Anticipación guardada: ${label}.`,
    emailLeadNextSendLabel: (time: string) => `Próximo aviso estimado: ${time}`,
    emailLeadOwnerOnly: 'Solo el propietario puede cambiar la anticipación.',
    emailLeadAutoNote: 'El envío automático funciona mientras el propietario tiene el tablero abierto (y requiere SMTP configurado).',
    emailLeadErrRange: 'Ingresa entre 0 y 10080 minutos (máximo 7 días).',
    emailLeadAtTime: 'Al momento del evento',
    emailLeadMinutes: (m: number) => `${m} min antes`,
    emailLeadHours: (h: number) => (h === 1 ? '1 hora antes' : `${h} horas antes`),
    emailLeadDays: (d: number) => (d === 1 ? '1 día antes' : `${d} días antes`),
    contactOwnerBtn: 'Mensaje',
    contactOwnerTitle: 'Enviar mensaje al propietario',
    contactOwnerSubtitle:
      'Envía un aviso o consulta directamente al propietario por correo electrónico (límite: 1 mensaje cada 12 horas).',
    contactOwnerSubjectLabel: 'Asunto',
    contactOwnerSubjectPlaceholder: 'ej. Cambio de turno o duda de stock',
    contactOwnerBodyLabel: 'Mensaje',
    contactOwnerBodyPlaceholder: 'Escribe tu mensaje...',
    contactOwnerSendBtn: 'Enviar mensaje',
    contactOwnerSentToast: 'Mensaje enviado al propietario por correo electrónico.',
    contactOwnerSavedOnlyToast:
      'Mensaje guardado en la bandeja del propietario (configura SMTP en el servidor para entrega por correo).',
    contactOwnerCooldownTitle: 'Límite de envío activo (1 cada 12h)',
    contactOwnerCooldownDesc: (timeLeft: string) =>
      `Podrás enviar otro mensaje en ${timeLeft}.`,
    contactOwnerErrRequired: 'Completa el asunto y el mensaje antes de enviar.',
    contactOwnerErrRateLimit: 'Debes esperar 12 horas antes de enviar otro mensaje.',
    ownerInboxTitle: 'Mensajes recibidos de cuentas aprobadas',
    ownerInboxEmpty: 'Aún no has recibido mensajes.',
    ownerInboxDeliverySent: 'Correo enviado',
    ownerInboxDeliverySaved: 'Solo bandeja',

    // Access Control & Owner Console
    accessConsoleBtn: 'Accesos',
    adminLoginLink: 'Acceso de administrador',
    adminConsoleTitle: 'Panel de control de accesos',
    adminConsoleBadge: 'Propietario principal',
    adminConsoleSubtitle:
      'Autoriza qué cuentas de Google pueden acceder a tus bases de datos y revisa solicitudes pendientes. Los tableros creados por otros usuarios siguen completamente aislados bajo su propio control.',
    openWorkspaceBtn: 'Abrir mis tableros',
    globalDirTitle: 'Directorio de cuentas autorizadas',
    globalDirHelp:
      'Agrega correos de Google de confianza para autorizarlos rápidamente en tus tableros actuales o futuros.',
    emailPlaceholder: 'usuario@gmail.com',
    labelPlaceholder: 'Nombre o nota (opcional)',
    applyAllBoardsLabel: 'Autorizar también en todos mis tableros actuales',
    addAuthorizedBtn: 'Autorizar',
    noGlobalAuthorized: 'Aún no has agregado cuentas autorizadas.',
    applyToBoardBtn: 'Aplicar a mis tableros',
    revokeBtn: 'Revocar',
    myOwnedBoardsTitle: 'Mis tableros y solicitudes',
    noOwnedBoards: 'Todavía no tienes tableros creados.',
    createFirstBoardBtn: 'Crear mi primer tablero',
    pendingRequestsTitle: 'Solicitudes pendientes',
    approveBtn: 'Aprobar',
    denyBtn: 'Rechazar',
    authorizedEmailsTitle: 'Cuentas de Google autorizadas',
    noAuthorizedEmailsYet: 'Solo tú puedes ver este tablero por ahora.',
    noPendingRequests: 'No hay solicitudes de acceso pendientes.',
    invalidEmailErr: 'Ingresa un correo electrónico válido.',
    emailAuthorizedToast: (email: string) => `Acceso autorizado para ${email}.`,
    emailRevokedToast: (email: string) => `Acceso revocado para ${email}.`,
    requestApprovedToast: (email: string) => `Solicitud aprobada para ${email}.`,
    requestDeniedToast: (email: string) => `Solicitud rechazada para ${email}.`,
    accessDeniedTitle: 'Autorización requerida',
    accessDeniedDesc:
      'Este tablero es privado. Para verlo o editarlo, solicita autorización al propietario usando tu cuenta de Google.',
    boardIdLabel: 'ID de tablero',
    signedInAsLabel: 'Sesión iniciada como',
    requestAccessBtn: 'Solicitar acceso',
    requestSentStatus: 'Solicitud pendiente',
    requestSentDesc:
      'Tu solicitud fue enviada al propietario del tablero. En cuanto la apruebe, podrás acceder automáticamente.',
    requestDeniedStatus: 'Solicitud rechazada',
    requestDeniedDesc:
      'El propietario rechazó esta solicitud. Puedes volver a intentarlo si crees que es un error.',
    cancelRequestBtn: 'Cancelar solicitud',
    goToMyWorkspaceBtn: 'Ir a mis propios tableros',
    checkAccessBtn: 'Comprobar acceso',
    requestSubmittedToast: 'Solicitud de acceso enviada al propietario.',
    requestCanceledToast: 'Solicitud de acceso cancelada.',
    isolationNote: 'Cada usuario controla de forma independiente quién puede acceder a sus propios tableros.',
    allowRequestsLabel: 'Permitir solicitudes de acceso',
    allowRequestsHelp: 'Si está desactivado, nadie podrá enviar nuevas solicitudes con este enlace.',
    tabBoardGeneral: 'General',
    tabBoardAccess: 'Accesos',

    // Toasts & Errors
    errSharedBoard: 'No se pudo abrir el tablero compartido o el enlace está desactivado.',
    errCreateInitialBoard: 'No se pudo crear tu tablero inicial.',
    errBoardMissing: 'Este tablero ya no existe.',
    reminderToast: (name: string, time: string) => `Recordatorio: ${name} a las ${time}`,
    alarmEnabled: 'Sonido de recordatorio activado',
    alarmMuted: 'Sonido de recordatorio silenciado',
    pushUnsupported: 'Tu navegador no admite notificaciones push.',
    pushEnabled: 'Alertas del navegador activadas.',
    pushDenied: 'Se denegó el permiso de notificaciones.',
    pushError: 'No se pudo solicitar el permiso de notificaciones.',
    boardCreatedToast: 'Se creó un tablero de 7 días con Evento A y Evento B.',
    seriesUpdatedToast: (name: string) => `Se actualizó "${name}".`,
    seriesShiftedToast: (name: string, savedCount: number) =>
      savedCount > 0
        ? `Se ajustó todo el tablero con "${name}". Se guardaron ${savedCount} ${savedCount === 1 ? 'evento completado' : 'eventos completados'}.`
        : `Se ajustó todo el tablero retroactivamente con "${name}".`,
    seriesRescheduledSavedToast: (name: string, savedCount: number) =>
      `Se reprogramó "${name}" y se guardaron ${savedCount} ${savedCount === 1 ? 'evento completado' : 'eventos completados'}.`,
    seriesAddedToast: (name: string) => `Se agregó "${name}" a la cuadrícula.`,
    seriesDeletedToast: (name: string) => `Se eliminó "${name}" y sus ocurrencias.`,
    settingsSavedToast: 'Ajustes del tablero guardados.',
    boardShiftedToast: 'Horario del tablero desplazado retroactivamente; eventos completados conservados.',
    archivedRemovedToast: 'Registro guardado eliminado.',
    archiveClearedToast: 'Lista de eventos guardados vaciada.',
    memberRemovedToast: 'Se revocó el acceso del colaborador.',
    boardDeletedToast: 'Tablero eliminado.',
    shareCopiedToast: 'Enlace compartible copiado al portapapeles.',
    icsDownloadedToast: 'Archivo de calendario .ics descargado.',
    errorBoundaryTitle: 'Ocurrió un error',
    errorBoundaryFallback: 'Un error inesperado interrumpió la vista de tu horario.',
    reloadApp: 'Recargar aplicación',
    pwaInstallBtn: 'Instalar app',
    pwaInstallShort: 'Instalar',
    pwaInstallIosBtn: 'Instalar en iOS',
    pwaIosGuideTitle: 'Instalar en iPhone / iPad',
    pwaIosStep1: 'Toca el botón Compartir en la barra de Safari.',
    pwaIosStep2: 'Desplázate y elige "Agregar a pantalla de inicio".',
    pwaIosStep3: 'Confirma tocando "Agregar".',
    pwaOfflineBanner: 'Sin conexión — mostrando datos guardados y cambios en cola.',
    pwaOfflineQueued: (n: number) =>
      `Sin conexión — ${n} ${n === 1 ? 'cambio pendiente' : 'cambios pendientes'} de sincronizar.`,
    pwaSyncingChanges: (n: number) =>
      `Sincronizando ${n} ${n === 1 ? 'cambio' : 'cambios'}...`,
    pwaPendingSyncShort: 'Pendiente',
    pwaPendingSyncBadge: 'Pendiente de sincronizar',
    pwaOfflineEmailNotice:
      'Necesitas conexión a internet para enviar correos. Vuelve a intentarlo cuando recuperes señal.',
    pushDeviceTitle: 'Notificaciones Push (PWA)',
    pushDeviceDescOn: 'Este dispositivo recibirá avisos nativos incluso con la app cerrada.',
    pushDeviceDescOff: 'Actívalas en este navegador o app instalada para recibir alertas al instante.',
    pushDeviceUnsupported: 'Este navegador no soporta notificaciones Web Push.',
    pushServerUnconfigured:
      'Configura VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY en el servidor para activar el envío Web Push.',
    pushEnableBtn: 'Activar push',
    pushDisableBtn: 'Desactivar',
    pushTestBtn: 'Probar aviso',
    pushEnabledToast: 'Notificaciones Push activadas en este dispositivo.',
    pushDisabledToast: 'Notificaciones Push desactivadas en este dispositivo.',
    pushTestSentToast: (n: number) =>
      n > 0
        ? `Aviso push enviado a ${n} ${n === 1 ? 'dispositivo' : 'dispositivos'}.`
        : 'No hay dispositivos suscritos para recibir el aviso.',
    pushErrorToast: 'No se pudo actualizar la suscripción Push.',
    pushOfflineNotice: 'Necesitas conexión para activar o probar notificaciones Push.',

    // Completion Mode Toggle & Individual Occurrence Rescheduling
    completionModeAria: 'Modo al marcar eventos completados',
    completionModeSimple: 'Solo completado',
    completionModeSimpleShort: 'Completado',
    completionModeTimed: 'Con hora',
    completionModeSimpleTitle: 'Marcar solo como completado (1 toque, sin registrar hora)',
    completionModeTimedTitle: 'Pedir la hora exacta en que se realizó el evento al marcarlo',
    completedSimpleLabel: 'Completado',
    editOccurrenceAria: (name: string) => `Cambiar horario de ${name}`,
    editOccurrenceTitle: 'Ajustar horario del evento',
    editOccurrenceCurrentLabel: 'Horario actual',
    editOccurrenceNewTimeLabel: 'Nueva fecha y hora',
    editOccurrenceShiftBadge: (diff: string) => `Diferencia: ${diff}`,
    editOccurrenceMovesToDay: (day: number) => `Pasa al Día ${day}`,
    editOccurrenceQuickShiftLabel: 'Ajuste rápido',
    editOccurrenceScopeLabel: '¿Qué eventos quieres actualizar?',
    editOccurrenceScopeSingleTitle: 'Solo este evento',
    editOccurrenceScopeSingleDesc: 'Cambia únicamente la hora de esta tarjeta; el resto de la serie permanece igual.',
    editOccurrenceScopeFutureTitle: 'Este y todos los futuros',
    editOccurrenceScopeFutureDesc: (count: number, name: string) =>
      count > 0
        ? `Ajusta prospectivamente este evento y los ${count} ${count === 1 ? 'evento futuro pendiente' : 'eventos futuros pendientes'} de "${name}" con la misma diferencia.`
        : `No hay otros eventos futuros pendientes en "${name}"; solo se actualizará este evento.`,
    editOccurrenceNextPreview: (time: string) => `Siguiente evento pasaría a: ${time}`,
    editOccurrenceSaveBtn: 'Guardar horario',
    editOccurrenceCompletionSection: 'Registro de cumplimiento',
    editOccurrenceCompletionTimedOpt: 'Mostrar hora de realización',
    editOccurrenceCompletionSimpleOpt: 'Solo completado (sin hora)',
    editOccurrenceCompletedAtLabel: 'Hora en que se hizo',
    occurrenceRescheduledSingleToast: (name: string, time: string) =>
      `Horario de "${name}" cambiado a ${time}.`,
    occurrenceRescheduledFutureToast: (name: string, count: number) =>
      `Se ajustó "${name}" y ${count} ${count === 1 ? 'evento futuro' : 'eventos futuros'} prospectivamente.`,
    occurrenceCompletionUpdatedToast: (name: string) =>
      `Registro de cumplimiento actualizado para "${name}".`,
    completeModalTitle: 'Marcar evento realizado',
    completeModalScheduledLabel: 'Programado',
    completeModalWhenLabel: '¿A qué hora se hizo?',
    completeModalNowBtn: 'Ahora',
    completeModalScheduledBtn: 'Hora programada',
    completeModalConfirmTimedBtn: 'Marcar con hora',
    completeModalConfirmSimpleBtn: 'Solo marcar completado',
  },
  en: {
    // Common
    appName: 'Rastreador de Eventos',
    cancel: 'Cancel',
    close: 'Close',
    save: 'Save',
    saving: 'Saving...',
    working: 'Working...',
    edit: 'Edit',
    delete: 'Delete',
    copy: 'Copy',
    copied: 'Copied',
    remove: 'Remove',
    all: 'All',
    loadingApp: 'Loading Rastreador de Eventos...',
    closeDialog: 'Close dialog',
    dismissNotice: 'Dismiss notification',
    day: 'Day',
    days: 'days',
    daySingular: 'day',
    everyHours: (h: number) => `Every ${h}h`,
    eventWord: (n: number) => (n === 1 ? 'event' : 'events'),
    memberWord: (n: number) => (n === 1 ? 'member' : 'members'),
    defaultBoardTitle: 'Weekly Schedule',
    numberedBoardTitle: (n: number) => `Schedule ${n}`,

    // Theme, Language & Time Format controls
    themeLight: 'Light mode',
    themeDark: 'Dark mode',
    switchToLight: 'Switch to light mode',
    switchToDark: 'Switch to dark mode',
    languageLabel: 'Language',
    timeFormatLabel: 'Time format',
    timeFormat12h: '12h',
    timeFormat24h: '24h',

    // AuthGate
    navGrid: 'Calendar Grid',
    navReminders: 'Reminders',
    navActivity: 'Activity Log',
    navAnalytics: 'Analytics',
    signInGoogle: 'Sign in with Google',
    signingIn: 'Signing in...',
    openingGoogle: 'Opening Google Sign-In...',
    continueGoogle: 'Continue with Google',
    authRequired: 'Required before accessing schedules',
    sharedInviteReady: 'Shared board invitation ready',
    heroTitle: 'Sequential event tracking synced in real time',
    heroSubtitle:
      'Coordinate repeating 6-hour, 8-hour, or custom schedules across a clean multi-day grid. Sign in with Google to view, check off, and share boards with your family or team.',
    featureGrid: '7-day default grid',
    featureAlerts: 'Alerts & .ics export',
    featureAudit: 'Immutable audit trail',
    featureAnalytics: 'Streaks & CSV report',
    sampleGridTitle: 'Sample 7-Day Grid',
    sampleRemaining: '46 remaining overall',
    sampleLeftA: 'Event A: 20 left',
    sampleLeftB: 'Event B: 26 left',
    signInErrorFallback: 'Sign-in was canceled or blocked.',

    // Navigation Tabs & Toolbar
    tabSchedule: 'Schedule',
    tabInventory: 'Inventory',
    tabAnalytics: 'Analytics',
    tabActivity: 'Activity',
    newSeries: 'New Event',
    newSeriesShort: 'New',
    newItem: 'New Item',
    newItemShort: 'Item',
    newBoard: 'New Board',
    selectBoardLabel: 'Select schedule board',
    preparingBoard: 'Preparing your board...',
    linkSharingOn: 'Link sharing on',
    linkSharingOff: 'Link sharing off',
    enableAlerts: 'Enable Alerts',
    alertsOn: 'Alerts on',
    noBrowserPush: 'No browser push',
    chimeOn: 'Chime On',
    chimeOff: 'Chime Off',
    chimeEnableTitle: 'Enable reminder chime',
    chimeMuteTitle: 'Mute reminder chime',
    shareLink: 'Share Link',
    settings: 'Settings',
    signOut: 'Sign out',
    summarySuffix: 'Schedule Summary',

    // CalendarGrid
    seriesOverviewTitle: (n: number) => `Repeatable Events (${n})`,
    exportIcs: 'Export .ics',
    noSeriesYet: 'No repeatable events on this board yet.',
    addFirstSeries: 'Add first repeatable event',
    leftOfTotal: (left: number, total: number) => `${left} left of ${total}`,
    atTime: 'At time',
    minBefore: (m: number) => `${m}m before`,
    editOrRename: (name: string) => `Edit or rename ${name}`,
    deleteSeriesAria: (name: string) => `Delete ${name}`,
    filterPlaceholder: 'Filter by series or day...',
    filterAria: 'Filter scheduled occurrences',
    showAllSeries: 'Show all series',
    statusFilterAria: 'Filter by completion status',
    statusAll: 'All',
    statusRemaining: 'Remaining',
    statusCompleted: 'Completed',
    noMatchingEvents: 'No matching events',
    doneLabel: 'Done',
    nextDueLabel: 'Next due',
    overdueLabel: 'Overdue',
    dueLabel: 'Due',
    savedCompletionsTitle: (n: number) => `Saved Completed Events (${n})`,
    savedCompletionsSubtitle:
      'Automatically preserved when a start date or schedule changes so your completed progress is never lost.',
    savedCompletedAtLabel: 'Completed',
    savedOriginalLabel: 'Original time',
    removeArchivedLabel: 'Remove record',
    clearArchiveLabel: 'Clear saved',
    rescheduleReasonLabel: 'Schedule start shifted',
    clearArchiveConfirmTitle: 'Clear saved completed events?',
    clearArchiveConfirmDesc:
      'This removes the archived records from this section. Active cells on the current board will not be affected.',
    clearArchiveConfirmBtn: 'Clear list',
    addSingleEventTitle: 'Add single event',
    addSingleEventOnDay: (day: number) => `Add event to Day ${day}`,
    addSingleEventSeriesLabel: 'Series',
    addSingleEventDateTimeLabel: 'Date & time',
    addSingleEventConfirmBtn: 'Add event',
    addSingleEventNeedSeries: 'Create at least one event series first to add an individual event.',
    deleteOccurrenceAria: (name: string) => `Delete event ${name}`,
    deleteOccurrenceTitle: 'Delete this event?',
    deleteOccurrenceDesc: (name: string, time: string) =>
      `Only the "${name}" event scheduled for ${time} will be removed. The rest of the series remains unchanged.`,
    deleteOccurrenceConfirm: 'Delete event',
    occurrenceAddedToast: (name: string) => `Added an event to "${name}".`,
    occurrenceDeletedToast: (name: string) => `Removed the event from "${name}".`,
    seriesMetaCategoryLabel: 'Category',
    seriesMetaCategoryPlaceholder: 'e.g. Operations, Review, Logistics',
    seriesMetaPriorityLabel: 'Priority',
    seriesMetaPriorityOptions: {
      low: 'Low',
      normal: 'Normal',
      high: 'High',
      critical: 'Critical',
    } as Record<string, string>,
    seriesMetaResponsibleLabel: 'Owner / Assignee',
    seriesMetaResponsiblePlaceholder: 'e.g. Alex, Shift team',
    seriesMetaLocationLabel: 'Location or link',
    seriesMetaLocationPlaceholder: 'e.g. Room B or https://...',
    seriesMetaDescriptionLabel: 'Description / Notes',
    seriesMetaDescriptionPlaceholder: 'Instructions, details, or general notes for this repeatable event…',
    seriesDetailsBtn: 'Details',
    seriesDetailsAria: (name: string) => `View details and comments for ${name}`,
    seriesDetailsTitle: (name: string) => name,
    seriesDetailsScheduleLabel: 'Schedule',
    seriesDetailsProgressLabel: 'Progress',
    seriesDetailsNoMeta: 'No extra description yet. Edit this repeatable event to add category, assignee, location, or notes.',
    seriesCommentsTitle: (n: number) => `Comments (${n})`,
    seriesCommentsEmpty: 'No comments on this repeatable event yet.',
    seriesCommentsPlaceholder: 'Write a comment or note…',
    seriesCommentsSendBtn: 'Post',
    seriesCommentDeleteAria: 'Delete comment',
    seriesCommentAddedToast: 'Comment posted.',
    seriesCommentDeletedToast: 'Comment deleted.',
    seriesCommentErrEmpty: 'Write a comment before posting.',
    seriesConfigBtn: 'Configure event',
    addRepeatableBtn: 'Add repeatable event',

    // BottomCounterBar
    liveCountersAria: 'Live remaining event counters',
    remainingCount: (n: number) => `${n} remaining`,
    ofTotal: (n: number) => `of ${n} total`,
    noActiveSeries: 'No active series',
    seriesComplete: 'Complete',
    seriesLeft: (n: number) => `${n} left`,
    counterDetailsOpen: 'Details',
    counterDetailsClose: 'Hide',
    counterMenuTitle: 'Remaining by series',
    seriesCountShort: (n: number) => `${n} series`,

    // SeriesModal
    newSeriesTitle: 'New Event Series',
    editSeriesTitle: (name: string) => `Edit "${name}"`,
    seriesNameLabel: 'Series Name',
    seriesNamePlaceholder: 'e.g., Antibiotic Dose, Hydration Check',
    intervalLabel: 'Repeat Interval (hours)',
    durationLabel: 'Duration (days)',
    startDateTimeLabel: 'Start Date & Time',
    colorTagLabel: 'Color Tag',
    smartReminderLabel: 'Smart Reminder Alert',
    notifyBeforeLabel: 'Notify before event:',
    offset0: 'At scheduled time',
    offset5: '5 minutes before',
    offset10: '10 minutes before',
    offset15: '15 minutes before',
    offset30: '30 minutes before',
    offset60: '1 hour before',
    generatesPrefix: 'Generates',
    generatesSuffix: (n: number, h: number, d: number) =>
      `occurrence ${n === 1 ? 'cell' : 'cells'} (every ${h}h across ${d} ${d === 1 ? 'day' : 'days'}).`,
    rescheduleWarning:
      'Changing the interval, start date, or duration will regenerate this series\' occurrence cells.',
    reschedulePreserveHint:
      'Events already marked complete in this series will be preserved in the "Saved Completed Events" section on this board.',
    shiftEntireBoardLabel: 'Retroactively shift entire board',
    shiftEntireBoardHelp:
      'Shifts the board start date and all other series by the same offset while keeping their completed events intact.',
    createSeries: 'Create Series',
    saveChanges: 'Save Changes',
    errNameRequired: 'Enter a name for this event series.',
    errNameMax: (max: number) => `Series name must be ${max} characters or fewer.`,
    errIntervalRange: 'Interval must be between 1 and 168 hours.',
    errDurationRange: 'Duration must be between 1 and 31 days.',
    errStartRequired: 'Choose a start date and time.',
    errMaxCells: (est: number, max: number) =>
      `This schedule generates ${est} cells (maximum is ${max} per series). Increase the interval or shorten the duration.`,
    colors: {
      '#2563eb': 'Cobalt',
      '#0d9488': 'Teal',
      '#7c3aed': 'Violet',
      '#d97706': 'Amber',
      '#e11d48': 'Rose',
      '#059669': 'Emerald',
      '#4f46e5': 'Indigo',
      '#475569': 'Slate',
    } as Record<string, string>,

    // BoardSettingsModal
    boardSettingsTitle: 'Board Settings & Sharing',
    shareLinkTitle: 'Shareable Board Link',
    shareLinkHelp:
      'Anyone signed in with Google who has this link can collaborate in real time when link sharing is enabled.',
    shareUrlAria: 'Shareable board URL',
    boardNameLabel: 'Board Name',
    scheduleStartLabel: 'Schedule Start',
    defaultWindowLabel: 'Default Window (days)',
    allowShareLabel: 'Allow link sharing',
    allowShareHelp: 'Turn off to restrict this board to you and existing members.',
    collaboratorsTitle: (n: number) => `Collaborators (${n})`,
    roleOwner: 'Owner',
    roleMember: 'Member',
    deleteBoard: 'Delete Board',
    ownerOnlyNote: 'Only the owner can edit board settings.',

    // ConfirmModals
    deleteSeriesTitle: (name: string) => `Delete "${name}"?`,
    deleteSeriesDesc:
      'This permanently removes the event series and cascade-deletes all of its scheduled occurrence cells from this board. An entry will be recorded in the activity log.',
    deleteSeriesConfirm: 'Delete Series',
    deleteBoardTitle: (title: string) => `Delete board "${title}"?`,
    deleteBoardDesc:
      'This permanently deletes the board, its series, and all scheduled occurrences for all collaborators.',
    deleteBoardConfirm: 'Delete Board',

    // AnalyticsView
    analyticsTitle: 'Streak Analytics & Progress',
    analyticsSubtitle: (mins: number) =>
      `On-time rates reflect completions logged within ±${mins} minutes of scheduled time.`,
    analyticsEmpty:
      'Add at least one event series to see adherence streaks and daily progress analytics.',
    exportCsv: 'Export CSV',
    printPdf: 'Print / PDF',
    kpiCompletion: 'Overall completion',
    kpiDoneOf: (done: number, total: number) => `${done} of ${total} done`,
    kpiOnTime: 'On-time adherence',
    kpiWithin: (mins: number) => `within ±${mins}m`,
    kpiBestStreak: 'Longest series streak',
    kpiConsecutive: 'consecutive events',
    kpiRemaining: 'Remaining events',
    kpiAcrossSeries: (n: number) => `across ${n} series`,
    completedShort: 'Completed',
    onTimeShort: 'On time',
    currentStreakShort: 'Current streak',
    bestShort: 'Best',

    // ActivityView
    activityTitle: 'Activity & Audit Log',
    activitySubtitle:
      'Immutable record of who checked off, renamed, or changed items on this board.',
    activitySearchPlaceholder: 'Search user or event...',
    activitySearchAria: 'Search activity logs',
    activityFilterAria: 'Filter activity by action type',
    activityAllActions: 'All actions',
    activityEmpty: 'No matching activity entries recorded yet.',
    justNow: 'Just now',
    actionLabels: {
      board_created: 'Board created',
      board_updated: 'Board updated',
      series_created: 'Repeatable event added',
      series_renamed: 'Repeatable event renamed',
      series_updated: 'Repeatable event updated',
      series_deleted: 'Repeatable event deleted',
      series_comment_added: 'Comment added',
      series_comment_deleted: 'Comment deleted',
      occurrence_completed: 'Completed',
      occurrence_unchecked: 'Reopened',
      occurrence_created: 'Event added',
      occurrence_rescheduled: 'Schedule adjusted',
      occurrence_deleted: 'Event deleted',
      member_authorized: 'Access authorized',
      member_revoked: 'Access revoked',
      access_denied: 'Request denied',
      inventory_created: 'Item created',
      inventory_updated: 'Inventory updated',
      inventory_deleted: 'Item deleted',
      email_reminder_sent: 'Email reminder sent',
      owner_message_sent: 'Message to owner',
    },

    // Inventory
    inventoryTitle: 'Board Inventory',
    inventorySubtitle:
      'Track total needed, in inventory, used, and missing units in real time.',
    inventorySearchPlaceholder: 'Search item or category...',
    inventorySearchAria: 'Search inventory',
    inventoryFilterAll: 'All',
    inventoryFilterMissing: 'Missing',
    inventoryFilterPending: 'With pending',
    inventoryFilterLow: 'Low stock',
    inventoryKpiItems: 'Items',
    inventoryKpiUnits: 'In inventory',
    inventoryKpiNeeded: 'Total needed',
    inventoryKpiMissing: 'Missing',
    inventoryKpiUsed: 'Used',
    inventoryKpiPending: 'Pending',
    inventoryKpiLowStock: 'Low stock',
    inventoryTotalNeededLabel: 'TOTAL NEEDED',
    inventoryInStockLabel: 'IN INVENTORY',
    inventoryMissingLabel: 'MISSING',
    inventoryUsedLabel: 'USED',
    inventoryQtyLabel: 'IN INVENTORY',
    inventoryPendingLabel: 'Pending (optional)',
    inventoryLowBadge: 'Low stock',
    inventoryLowStockHelp: 'Flags as "Low stock" when IN INVENTORY is less than or equal to this value.',
    inventoryMissingFormulaHint: 'Auto-calculated: TOTAL NEEDED − (IN INVENTORY + USED).',
    inventoryEmptyTitle: 'No inventory items on this board yet',
    inventoryEmptyDesc:
      'Start with the two default items (ITEM 1 and ITEM 2) or create a custom item.',
    inventoryInitDefaults: 'Create ITEM 1 & ITEM 2',
    inventoryNoMatches: 'No items match the current filter.',
    inventoryUpdatedBy: (name: string) => `Updated by ${name}`,
    inventoryNewTitle: 'New Inventory Item',
    inventoryEditTitle: (name: string) => `Edit "${name}"`,
    inventoryNameLabel: 'Item Name',
    inventoryNamePlaceholder: 'e.g., ITEM 1, Supplies, Filters',
    inventoryUnitLabel: 'Unit (optional)',
    inventoryUnitPlaceholder: 'e.g., pcs, boxes, kg',
    inventoryCategoryLabel: 'Category (optional)',
    inventoryCategoryPlaceholder: 'e.g., Supplies, Equipment',
    inventoryMinStockLabel: 'Low-stock threshold (optional)',
    inventoryMinStockPlaceholder: 'e.g., 5',
    inventoryNotesLabel: 'Notes (optional)',
    inventoryNotesPlaceholder: 'Details, supplier, or location...',
    inventoryImageLabel: 'Item Image',
    inventoryImageUpload: 'Upload image',
    inventoryImageChange: 'Change image',
    inventoryImageRemove: 'Remove image',
    inventoryImageHint: 'JPG, PNG, or WebP. Automatically optimized.',
    inventoryErrName: 'Enter a name for this item.',
    inventoryErrQty: 'Numeric values must be between 0 and 999,999.',
    inventoryDeleteTitle: (name: string) => `Delete "${name}"?`,
    inventoryDeleteDesc:
      'This permanently removes the item and its image from this board inventory.',
    inventoryDeleteConfirm: 'Delete Item',
    inventoryCreatedToast: (name: string) => `Added "${name}" to inventory.`,
    inventoryUpdatedToast: (name: string) => `Updated "${name}".`,
    inventoryDeletedToast: (name: string) => `Removed "${name}" from inventory.`,
    inventorySeededToast: 'Added ITEM 1 and ITEM 2 to inventory.',

    // Board Profile & Banner Media
    boardAppearanceTitle: 'Profile & Banner Images',
    boardProfileLabel: 'Profile Picture',
    boardBannerLabel: 'Banner Picture',
    uploadProfileBtn: 'Upload profile',
    uploadBannerBtn: 'Upload banner',
    changeImageBtn: 'Change',
    removeImageBtn: 'Remove',
    boardMediaHint: 'JPG, PNG, or WebP. Visible to everyone authorized on this board.',
    boardMediaSavedToast: 'Board image updated.',
    boardMediaRemovedToast: 'Board image removed.',
    errImgType: 'Only JPG, PNG, or WebP images are supported.',
    errImgLarge: 'Image file must be 12 MB or smaller.',
    errImgFailed: 'Could not process the selected image.',
    boardBannerAlt: (title: string) => `${title} banner`,
    boardProfileAlt: (title: string) => `${title} profile`,

    // Email Reminders & Owner Messaging
    tabBoardEmails: 'Emails',
    emailSectionTitle: 'Email Reminders',
    emailSectionSubtitle:
      'Each email sends only a reminder for the single next upcoming event and includes a one-click unsubscribe link.',
    emailMySubscriptionTitle: 'My reminder subscription',
    emailSubscribedLabel: 'Subscribed to email reminders',
    emailUnsubscribedLabel: 'Unsubscribed from email reminders',
    emailSubscribeBtn: 'Subscribe',
    emailUnsubscribeBtn: 'Unsubscribe',
    emailSubscribedToast: 'Subscribed to email reminders.',
    emailUnsubscribedToast: 'Unsubscribed from email reminders.',
    emailAutoUnsubSyncedToast: 'Your email unsubscribe request was synced.',
    emailNextEventTitle: 'Next upcoming event to send',
    emailNoUpcomingEvent: 'No remaining upcoming events on this board.',
    emailSendNowBtn: 'Send next-event reminder',
    emailSendingBtn: 'Sending...',
    emailSentToast: (n: number) => `Next-event reminder sent to ${n} ${n === 1 ? 'account' : 'accounts'}.`,
    emailNoSubscribedToast: 'No subscribed accounts are available to email.',
    emailSmtpMissingNotice:
      'Live email delivery requires configuring SMTP environment variables in server Secrets. Subscriptions and messages are still saved in real time.',
    emailRecipientsTitle: 'Authorized accounts & email status',
    emailStatusSubscribed: 'Subscribed',
    emailStatusUnsubscribed: 'Unsubscribed',
    emailLeadTitle: 'Email reminder lead time',
    emailLeadHelp:
      'Choose how far before the next upcoming event this board sends email reminders.',
    emailLeadCustomOption: 'Custom (minutes)',
    emailLeadCustomMinutesLabel: 'Minutes before (0–10080)',
    emailLeadSaveBtn: 'Save timing',
    emailLeadSavedToast: (label: string) => `Reminder lead time saved: ${label}.`,
    emailLeadNextSendLabel: (time: string) => `Next reminder scheduled: ${time}`,
    emailLeadOwnerOnly: 'Only the board owner can change the lead time.',
    emailLeadAutoNote: 'Automatic sends run while the board owner has this board open (and require SMTP configured).',
    emailLeadErrRange: 'Enter between 0 and 10080 minutes (up to 7 days).',
    emailLeadAtTime: 'At event time',
    emailLeadMinutes: (m: number) => `${m} min before`,
    emailLeadHours: (h: number) => (h === 1 ? '1 hour before' : `${h} hours before`),
    emailLeadDays: (d: number) => (d === 1 ? '1 day before' : `${d} days before`),
    contactOwnerBtn: 'Message',
    contactOwnerTitle: 'Message the board owner',
    contactOwnerSubtitle:
      'Send a quick note directly to the owner by email (limit: 1 message every 12 hours).',
    contactOwnerSubjectLabel: 'Subject',
    contactOwnerSubjectPlaceholder: 'e.g., Shift update or stock question',
    contactOwnerBodyLabel: 'Message',
    contactOwnerBodyPlaceholder: 'Write your message...',
    contactOwnerSendBtn: 'Send message',
    contactOwnerSentToast: 'Message emailed to the owner.',
    contactOwnerSavedOnlyToast:
      'Message saved to the owner inbox (configure SMTP secrets on the server for email delivery).',
    contactOwnerCooldownTitle: 'Rate limit active (1 per 12h)',
    contactOwnerCooldownDesc: (timeLeft: string) =>
      `You can send another message in ${timeLeft}.`,
    contactOwnerErrRequired: 'Please enter both a subject and message.',
    contactOwnerErrRateLimit: 'Please wait 12 hours before sending another message.',
    ownerInboxTitle: 'Messages from approved accounts',
    ownerInboxEmpty: 'No messages received yet.',
    ownerInboxDeliverySent: 'Email sent',
    ownerInboxDeliverySaved: 'Inbox only',

    // Access Control & Owner Console
    accessConsoleBtn: 'Access',
    adminLoginLink: 'Admin access',
    adminConsoleTitle: 'Access Control Console',
    adminConsoleBadge: 'Primary Owner',
    adminConsoleSubtitle:
      'Authorize which Google accounts can access your databases and review pending access requests. Boards created by other users stay completely isolated under their own control.',
    openWorkspaceBtn: 'Open My Workspace',
    globalDirTitle: 'Authorized Google Accounts Directory',
    globalDirHelp:
      'Add trusted Google emails here to quickly authorize them across your current or future boards.',
    emailPlaceholder: 'user@gmail.com',
    labelPlaceholder: 'Name or note (optional)',
    applyAllBoardsLabel: 'Also authorize on all of my current boards',
    addAuthorizedBtn: 'Authorize',
    noGlobalAuthorized: 'You have not added any authorized accounts yet.',
    applyToBoardBtn: 'Apply to my boards',
    revokeBtn: 'Revoke',
    myOwnedBoardsTitle: 'My Boards & Requests',
    noOwnedBoards: 'You do not have any boards yet.',
    createFirstBoardBtn: 'Create My First Board',
    pendingRequestsTitle: 'Pending Requests',
    approveBtn: 'Approve',
    denyBtn: 'Deny',
    authorizedEmailsTitle: 'Authorized Google Accounts',
    noAuthorizedEmailsYet: 'Only you can view this board right now.',
    noPendingRequests: 'No pending access requests.',
    invalidEmailErr: 'Enter a valid email address.',
    emailAuthorizedToast: (email: string) => `Authorized access for ${email}.`,
    emailRevokedToast: (email: string) => `Revoked access for ${email}.`,
    requestApprovedToast: (email: string) => `Approved request for ${email}.`,
    requestDeniedToast: (email: string) => `Denied request for ${email}.`,
    accessDeniedTitle: 'Authorization required',
    accessDeniedDesc:
      'This board is private. To view or edit it, request authorization from the board owner with your Google account.',
    boardIdLabel: 'Board ID',
    signedInAsLabel: 'Signed in as',
    requestAccessBtn: 'Request Access',
    requestSentStatus: 'Request pending',
    requestSentDesc:
      'Your request has been sent to the board owner. Once approved, access will unlock automatically.',
    requestDeniedStatus: 'Request denied',
    requestDeniedDesc:
      'The owner denied this request. You can submit again if you believe this was a mistake.',
    cancelRequestBtn: 'Cancel Request',
    goToMyWorkspaceBtn: 'Go to My Own Boards',
    checkAccessBtn: 'Check Access',
    requestSubmittedToast: 'Access request sent to the board owner.',
    requestCanceledToast: 'Access request canceled.',
    isolationNote: 'Every user independently controls who can access their own boards.',
    allowRequestsLabel: 'Allow access requests',
    allowRequestsHelp: 'When turned off, nobody can submit new access requests using this link.',
    tabBoardGeneral: 'General',
    tabBoardAccess: 'Access',

    // Toasts & Errors
    errSharedBoard: 'That shared board link could not be opened or link sharing is disabled.',
    errCreateInitialBoard: 'Unable to create your initial schedule board.',
    errBoardMissing: 'This board no longer exists.',
    reminderToast: (name: string, time: string) => `Reminder: ${name} at ${time}`,
    alarmEnabled: 'Alarm chime enabled',
    alarmMuted: 'Alarm chime muted',
    pushUnsupported: 'Browser notifications are not supported in this browser.',
    pushEnabled: 'Browser reminders enabled.',
    pushDenied: 'Notification permission was denied.',
    pushError: 'Could not request notification permission.',
    boardCreatedToast: 'Created new 7-day board with Event A and Event B.',
    seriesUpdatedToast: (name: string) => `Updated "${name}".`,
    seriesShiftedToast: (name: string, savedCount: number) =>
      savedCount > 0
        ? `Retroactively shifted the board with "${name}". Saved ${savedCount} completed ${savedCount === 1 ? 'event' : 'events'}.`
        : `Retroactively shifted the entire board with "${name}".`,
    seriesRescheduledSavedToast: (name: string, savedCount: number) =>
      `Rescheduled "${name}" and saved ${savedCount} completed ${savedCount === 1 ? 'event' : 'events'}.`,
    seriesAddedToast: (name: string) => `Added "${name}" to the grid.`,
    seriesDeletedToast: (name: string) => `Deleted "${name}" and its occurrences.`,
    settingsSavedToast: 'Board settings saved.',
    boardShiftedToast: 'Board schedule shifted retroactively; completed events preserved.',
    archivedRemovedToast: 'Saved record removed.',
    archiveClearedToast: 'Saved completed events cleared.',
    memberRemovedToast: 'Removed collaborator access.',
    boardDeletedToast: 'Board deleted.',
    shareCopiedToast: 'Shareable board link copied to clipboard.',
    icsDownloadedToast: 'Calendar .ics file downloaded.',
    errorBoundaryTitle: 'Something went wrong',
    errorBoundaryFallback: 'An unexpected error interrupted your schedule view.',
    reloadApp: 'Reload App',
    pwaInstallBtn: 'Install app',
    pwaInstallShort: 'Install',
    pwaInstallIosBtn: 'Install on iOS',
    pwaIosGuideTitle: 'Install on iPhone / iPad',
    pwaIosStep1: 'Tap the Share button in the Safari toolbar.',
    pwaIosStep2: 'Scroll down and choose "Add to Home Screen".',
    pwaIosStep3: 'Confirm by tapping "Add".',
    pwaOfflineBanner: 'Offline — showing cached data and queuing changes.',
    pwaOfflineQueued: (n: number) =>
      `Offline — ${n} ${n === 1 ? 'change' : 'changes'} queued to sync.`,
    pwaSyncingChanges: (n: number) =>
      `Syncing ${n} ${n === 1 ? 'change' : 'changes'}...`,
    pwaPendingSyncShort: 'Pending',
    pwaPendingSyncBadge: 'Pending sync',
    pwaOfflineEmailNotice:
      'An internet connection is required to send emails. Try again when back online.',
    pushDeviceTitle: 'Push Notifications (PWA)',
    pushDeviceDescOn: 'This device will receive native alerts even when the app is closed.',
    pushDeviceDescOff: 'Enable on this browser or installed app to receive instant alerts.',
    pushDeviceUnsupported: 'This browser does not support Web Push notifications.',
    pushServerUnconfigured:
      'Configure VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on the server to enable Web Push delivery.',
    pushEnableBtn: 'Enable push',
    pushDisableBtn: 'Disable',
    pushTestBtn: 'Test push',
    pushEnabledToast: 'Push notifications enabled on this device.',
    pushDisabledToast: 'Push notifications disabled on this device.',
    pushTestSentToast: (n: number) =>
      n > 0
        ? `Push notification sent to ${n} ${n === 1 ? 'device' : 'devices'}.`
        : 'No subscribed devices found for this board.',
    pushErrorToast: 'Could not update Push subscription.',
    pushOfflineNotice: 'An internet connection is required to enable or test Push notifications.',

    // Completion Mode Toggle & Individual Occurrence Rescheduling
    completionModeAria: 'Event completion logging mode',
    completionModeSimple: 'Done only',
    completionModeSimpleShort: 'Done only',
    completionModeTimed: 'Log time',
    completionModeSimpleTitle: 'Mark simply as completed (1 tap, no completion time shown)',
    completionModeTimedTitle: 'Prompt for the exact time the event was completed',
    completedSimpleLabel: 'Completed',
    editOccurrenceAria: (name: string) => `Change schedule for ${name}`,
    editOccurrenceTitle: 'Adjust Event Time',
    editOccurrenceCurrentLabel: 'Current time',
    editOccurrenceNewTimeLabel: 'New date & time',
    editOccurrenceShiftBadge: (diff: string) => `Shift: ${diff}`,
    editOccurrenceMovesToDay: (day: number) => `Moves to Day ${day}`,
    editOccurrenceQuickShiftLabel: 'Quick shift',
    editOccurrenceScopeLabel: 'Which events should be updated?',
    editOccurrenceScopeSingleTitle: 'Only this event',
    editOccurrenceScopeSingleDesc: 'Updates only this card; all other occurrences stay untouched.',
    editOccurrenceScopeFutureTitle: 'This and all future events',
    editOccurrenceScopeFutureDesc: (count: number, name: string) =>
      count > 0
        ? `Prospectively shifts this event and ${count} upcoming ${count === 1 ? 'occurrence' : 'occurrences'} in "${name}" by the same offset.`
        : `No other upcoming occurrences remain in "${name}"; only this event will be updated.`,
    editOccurrenceNextPreview: (time: string) => `Next occurrence moves to: ${time}`,
    editOccurrenceSaveBtn: 'Save Schedule',
    editOccurrenceCompletionSection: 'Completion record',
    editOccurrenceCompletionTimedOpt: 'Record exact completion time',
    editOccurrenceCompletionSimpleOpt: 'Mark simply completed (no time)',
    editOccurrenceCompletedAtLabel: 'Completed at',
    occurrenceRescheduledSingleToast: (name: string, time: string) =>
      `Rescheduled "${name}" to ${time}.`,
    occurrenceRescheduledFutureToast: (name: string, count: number) =>
      `Rescheduled "${name}" and shifted ${count} future ${count === 1 ? 'event' : 'events'}.`,
    occurrenceCompletionUpdatedToast: (name: string) =>
      `Updated completion record for "${name}".`,
    completeModalTitle: 'Log Event Completion',
    completeModalScheduledLabel: 'Scheduled',
    completeModalWhenLabel: 'What time was it done?',
    completeModalNowBtn: 'Now',
    completeModalScheduledBtn: 'Scheduled time',
    completeModalConfirmTimedBtn: 'Mark with time',
    completeModalConfirmSimpleBtn: 'Mark done only',
  },
} as const;

export type TranslationDict = typeof TRANSLATIONS.es | typeof TRANSLATIONS.en;

interface PreferencesContextValue {
  lang: Language;
  locale: string;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  timeFormat: TimeFormat;
  hour12: boolean;
  setTimeFormat: (format: TimeFormat) => void;
  toggleTimeFormat: () => void;
  completionMode: CompletionMode;
  setCompletionMode: (mode: CompletionMode) => void;
  toggleCompletionMode: () => void;
  t: TranslationDict;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      if (saved === 'en' || saved === 'es') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'es';
  });

  const [theme, setThemeState] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'dark';
  });

  const [timeFormat, setTimeFormatState] = useState<TimeFormat>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_TIME_FORMAT_KEY);
      if (saved === '12h' || saved === '24h') return saved;
    } catch {
      // Ignore storage access errors
    }
    return '12h';
  });

  const [completionMode, setCompletionModeState] = useState<CompletionMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_COMPLETION_MODE_KEY);
      if (saved === 'timed' || saved === 'simple') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'timed';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // Ignore storage access errors
    }
  }, [lang]);

  useEffect(() => {
    const root = document.documentElement;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (theme === 'dark') {
      root.classList.add('dark');
      themeMeta?.setAttribute('content', '#020617');
    } else {
      root.classList.remove('dark');
      themeMeta?.setAttribute('content', '#f8fafc');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TIME_FORMAT_KEY, timeFormat);
    } catch {
      // Ignore storage access errors
    }
  }, [timeFormat]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_COMPLETION_MODE_KEY, completionMode);
    } catch {
      // Ignore storage access errors
    }
  }, [completionMode]);

  const setLang = useCallback((next: Language) => setLangState(next), []);
  const toggleLang = useCallback(() => setLangState((prev) => (prev === 'es' ? 'en' : 'es')), []);
  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(() => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')), []);
  const setTimeFormat = useCallback((next: TimeFormat) => setTimeFormatState(next), []);
  const toggleTimeFormat = useCallback(
    () => setTimeFormatState((prev) => (prev === '12h' ? '24h' : '12h')),
    []
  );
  const setCompletionMode = useCallback((next: CompletionMode) => setCompletionModeState(next), []);
  const toggleCompletionMode = useCallback(
    () => setCompletionModeState((prev) => (prev === 'timed' ? 'simple' : 'timed')),
    []
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      lang,
      locale: lang === 'es' ? 'es-ES' : 'en-US',
      setLang,
      toggleLang,
      theme,
      setTheme,
      toggleTheme,
      timeFormat,
      hour12: timeFormat === '12h',
      setTimeFormat,
      toggleTimeFormat,
      completionMode,
      setCompletionMode,
      toggleCompletionMode,
      t: TRANSLATIONS[lang],
    }),
    [
      lang,
      setLang,
      toggleLang,
      theme,
      setTheme,
      toggleTheme,
      timeFormat,
      setTimeFormat,
      toggleTimeFormat,
      completionMode,
      setCompletionMode,
      toggleCompletionMode,
    ]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
};

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
