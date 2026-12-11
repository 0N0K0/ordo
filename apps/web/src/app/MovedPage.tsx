import { Navigate, useLocation, useParams } from 'react-router';
import { movedPath } from './pages';

/**
 * Old address of a page that moved: the same page at its new address (`movedPath`), the rest of the path, the query
 * and the anchor kept, so that the links saved before keep working.
 * @param {{ to: string }} props New address of the page (`PAGES.x.path`).
 * @returns {JSX.Element} Redirect.
 */
export function MovedPage({ to }: { to: string }) {
  const rest = useParams()['*'];
  const { search, hash } = useLocation();
  return <Navigate to={movedPath(to, { rest, search, hash })} replace />;
}
