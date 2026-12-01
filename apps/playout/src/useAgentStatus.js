import { useEffect, useState } from 'react';

export function useAgentStatus(status) {
  const [snapshot, setSnapshot] = useState(null);
  const [connection, setConnection] = useState('');

  useEffect(() => {
    let mounted = true;
    let timer;
    async function refresh() {
      try {
        const value = await status();
        if (mounted) {
          setSnapshot(value);
          setConnection('');
        }
      } catch (error) {
        if (mounted) {
          setSnapshot(null);
          setConnection(error.message);
        }
      } finally {
        if (mounted) timer = setTimeout(refresh, 400);
      }
    }
    refresh();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, [status]);

  return { snapshot, setSnapshot, connection };
}
