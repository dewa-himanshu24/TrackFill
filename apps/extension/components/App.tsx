import { messages } from '../lib/messages.ts';
import { CONSENT_VERSION, consentItem, tokensItem } from '../lib/storage.ts';
import { ConnectScreen } from './ConnectScreen.tsx';
import { ConsentScreen } from './ConsentScreen.tsx';
import { FillCard } from './FillCard.tsx';
import { Footer } from './Footer.tsx';
import { SaveScreen } from './SaveScreen.tsx';
import { type Services, ServicesContext } from './services.ts';
import { Loading } from './ui.tsx';
import { useStored } from './use-stored.ts';

/**
 * The popup and the side panel. The popup reads the page when it opens (opening it is the user's
 * click); the side panel stays open across tabs, so it reads only when "Read this page" is clicked.
 */
type Screen = 'loading' | 'consent' | 'connect' | 'save';

function useScreen(): Screen {
  const consent = useStored(consentItem);
  const tokens = useStored(tokensItem);
  if (consent === undefined || tokens === undefined) return 'loading';
  if (consent === null || consent.version < CONSENT_VERSION) return 'consent';
  return tokens === null ? 'connect' : 'save';
}

export function App({ services, surface }: { services: Services; surface: 'popup' | 'sidepanel' }) {
  const screen = useScreen();

  return (
    <ServicesContext.Provider value={services}>
      <main className={`p-3 text-slate-900 ${surface === 'popup' ? 'w-80' : 'w-full'}`}>
        <h1 className="mb-2 text-lg font-semibold text-teal-800">{messages.appName}</h1>
        {screen === 'loading' ? <Loading label={messages.save.reading} /> : null}
        {screen === 'consent' ? <ConsentScreen /> : null}
        {screen === 'connect' ? <ConnectScreen /> : null}
        {screen === 'save' ? (
          <>
            <SaveScreen readOnOpen={surface === 'popup'} />
            <FillCard />
            <Footer />
          </>
        ) : null}
      </main>
    </ServicesContext.Provider>
  );
}
