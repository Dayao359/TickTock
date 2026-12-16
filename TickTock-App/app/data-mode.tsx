import { Redirect } from 'expo-router';

export default function DataModeRedirect() {
  return <Redirect href={{ pathname: '/settings', params: { section: 'data' } }} />;
}
