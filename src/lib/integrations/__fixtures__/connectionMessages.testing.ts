// The catalog entries the connection-health work (Meta reconnect banner, duplicate-login removal)
// adds to messages/{settings,common}/{en,es,pt-BR}.json. Tests merge them over the real catalogs so
// they pass before and after the entries land; the copy lives here once so the two cannot drift.

export const CONNECTION_MESSAGES = {
  en: {
    settings: {
      metaPublishBlockedTitle: "This connection can't publish to Instagram",
      metaPublishBlockedBody: 'Reconnect with Facebook and accept all permissions.',
      metaPublishMissingScopes: 'Missing permission: {scopes}',
      metaPublishReconnectCta: 'Reconnect with Facebook',
      metaPublishUnverifiedBody: 'Reconnect with Facebook to verify publishing access.',
      metaPublishUnverifiedTitle: "We couldn't verify Instagram publishing access",
      metaReauthTitle: "Meta stopped accepting this brand's Facebook connection",
      metaReauthBody:
        "Posts can't publish and results can't refresh until the connection is reconnected with Facebook.",
      metaReauthMetaSaid: 'Meta said: "{message}"',
      metaReauthTeammateNote:
        'This connection belongs to a teammate. They can reconnect it, or you can connect your own Facebook here.',
    },
    common: {
      disconnectDraftsHeading:
        '{count, plural, one {# unpublished draft uses this login:} other {# unpublished drafts use this login:}}',
      disconnectDraftRelinks: 'Re-links',
      disconnectDraftStaysUnlinked: 'Stays unlinked',
      disconnectDraftUntitled: 'Untitled draft',
      disconnectDraftsMore: '…and {count} more',
      disconnectDraftsRelinkCount:
        '{count, plural, one {# re-links on its own to another login on the brand.} other {# re-link on their own to another login on the brand.}}',
      disconnectDraftsUnlinkedCount:
        '{count, plural, one {# will have no account until you pick one.} other {# will have no account until you pick one.}}',
      disconnectDuplicateLoginNote:
        'Another of your logins reaches the same accounts, so they stay connected after you remove this one.',
      disconnectDraftsRelinkedToast:
        '{count, plural, one { # draft re-linked to your other login.} other { # drafts re-linked to your other login.}}',
    },
  },
  es: {
    settings: {
      metaPublishBlockedTitle: 'Esta conexión no puede publicar en Instagram',
      metaPublishBlockedBody: 'Vuelve a conectar con Facebook y acepta todos los permisos.',
      metaPublishMissingScopes: 'Permiso faltante: {scopes}',
      metaPublishReconnectCta: 'Reconectar con Facebook',
      metaPublishUnverifiedBody:
        'Vuelve a conectar con Facebook para verificar el acceso de publicación.',
      metaPublishUnverifiedTitle: 'No pudimos verificar el acceso para publicar en Instagram',
      metaReauthTitle: 'Meta dejó de aceptar la conexión de Facebook de esta marca',
      metaReauthBody:
        'Las publicaciones no pueden salir y los resultados no se actualizan hasta que se vuelva a conectar con Facebook.',
      metaReauthMetaSaid: 'Meta dijo: "{message}"',
      metaReauthTeammateNote:
        'Esta conexión pertenece a otra persona del equipo. Puede volver a conectarla, o puedes conectar tu propio Facebook aquí.',
    },
    common: {
      disconnectDraftsHeading:
        '{count, plural, one {# borrador sin publicar usa este inicio de sesión:} other {# borradores sin publicar usan este inicio de sesión:}}',
      disconnectDraftRelinks: 'Se vuelve a vincular',
      disconnectDraftStaysUnlinked: 'Queda sin vincular',
      disconnectDraftUntitled: 'Borrador sin título',
      disconnectDraftsMore: '…y {count} más',
      disconnectDraftsRelinkCount:
        '{count, plural, one {# se vuelve a vincular solo a otro inicio de sesión de la marca.} other {# se vuelven a vincular solos a otro inicio de sesión de la marca.}}',
      disconnectDraftsUnlinkedCount:
        '{count, plural, one {# quedará sin cuenta hasta que elijas una.} other {# quedarán sin cuenta hasta que elijas una.}}',
      disconnectDuplicateLoginNote:
        'Otro de tus inicios de sesión llega a las mismas cuentas, así que siguen conectadas cuando quites este.',
      disconnectDraftsRelinkedToast:
        '{count, plural, one { # borrador se volvió a vincular a tu otro inicio de sesión.} other { # borradores se volvieron a vincular a tu otro inicio de sesión.}}',
    },
  },
  'pt-BR': {
    settings: {
      metaPublishBlockedTitle: 'Esta conexão não pode publicar no Instagram',
      metaPublishBlockedBody: 'Reconecte com o Facebook e aceite todas as permissões.',
      metaPublishMissingScopes: 'Permissão ausente: {scopes}',
      metaPublishReconnectCta: 'Reconectar com o Facebook',
      metaPublishUnverifiedBody: 'Reconecte com o Facebook para verificar o acesso de publicação.',
      metaPublishUnverifiedTitle: 'Não foi possível verificar o acesso de publicação no Instagram',
      metaReauthTitle: 'A Meta deixou de aceitar a conexão do Facebook desta marca',
      metaReauthBody:
        'As publicações não saem e os resultados não atualizam até a conexão ser refeita com o Facebook.',
      metaReauthMetaSaid: 'A Meta disse: "{message}"',
      metaReauthTeammateNote:
        'Esta conexão pertence a outra pessoa da equipe. Ela pode reconectá-la, ou você pode conectar o seu próprio Facebook aqui.',
    },
    common: {
      disconnectDraftsHeading:
        '{count, plural, one {# rascunho não publicado usa este login:} other {# rascunhos não publicados usam este login:}}',
      disconnectDraftRelinks: 'É revinculado',
      disconnectDraftStaysUnlinked: 'Fica sem vínculo',
      disconnectDraftUntitled: 'Rascunho sem título',
      disconnectDraftsMore: '…e mais {count}',
      disconnectDraftsRelinkCount:
        '{count, plural, one {# é revinculado sozinho a outro login da marca.} other {# são revinculados sozinhos a outro login da marca.}}',
      disconnectDraftsUnlinkedCount:
        '{count, plural, one {# fica sem conta até você escolher uma.} other {# ficam sem conta até você escolher uma.}}',
      disconnectDuplicateLoginNote:
        'Outro login seu alcança as mesmas contas, então elas continuam conectadas depois que você remover este.',
      disconnectDraftsRelinkedToast:
        '{count, plural, one { # rascunho foi revinculado ao seu outro login.} other { # rascunhos foram revinculados ao seu outro login.}}',
    },
  },
} as const;
