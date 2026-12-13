import { Navigate, useParams } from "react-router-dom";

export default function PlaybackTab() {
  const { code } = useParams();
  return <Navigate replace to={"/watch-party/" + encodeURIComponent(code)} />;
}
