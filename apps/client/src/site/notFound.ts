// The 404 page (website spec §3.1): its text and Home link are in 404.html; this brings the site's look and art.
import { footer, topBar } from './chrome';
import { showLobbyArt, siteRoot } from './page';
import './site.css';

const root = siteRoot();
root.prepend(topBar('none'));
root.append(footer());
document.documentElement.classList.add('subpage');
showLobbyArt();
