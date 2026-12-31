import { useState } from 'react';
import { useToast } from '../../context/toast-context.js';
import { forgetDevice } from '../../lib/device.js';
import Button from '../ui/Button.jsx';
import ConfirmDialog from '../ui/ConfirmDialog.jsx';

export default function ThisDevice() {
  const [asking, setAsking] = useState(false);
  const notify = useToast();

  return (
    <section aria-labelledby="this-device" className="mt-6 rounded-xl bg-midnight p-5 sm:p-7">
      <h2 id="this-device" className="text-3xl">
        This device
      </h2>
      <p className="mt-1 max-w-prose text-haze">This browser remembers your city, your favourite cinemas, the films you looked at and other choices, for everyone who uses it. Your account, bookings and watchlist are not kept here.</p>
      <Button variant="secondary" onClick={() => setAsking(true)} className="mt-4">
        Forget my choices
      </Button>
      <ConfirmDialog
        open={asking}
        title="Forget your choices on this device?"
        message="Your city, favourite cinemas, films you looked at, unsent texts and other choices in this browser are removed. You stay signed in."
        confirmLabel="Forget choices"
        send={async () => {
          forgetDevice();
          return { data: true };
        }}
        onClose={() => setAsking(false)}
        onDone={() => notify('This device has forgotten your choices.')}
      />
    </section>
  );
}
