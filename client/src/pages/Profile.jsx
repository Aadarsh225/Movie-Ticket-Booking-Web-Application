import { UserProfile } from '@clerk/react';
import EmailChoices from '../components/auth/EmailChoices.jsx';
import MyData from '../components/auth/MyData.jsx';
import ThisDevice from '../components/auth/ThisDevice.jsx';

export default function Profile() {
  return (
    <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
      <title>Your profile | Movie Ticket Booking</title>
      <h1 className="text-5xl font-extrabold sm:text-6xl">Your profile</h1>
      <p className="mt-3 max-w-prose text-haze">Change your name, photo, email or password. Booking emails go to your primary email address.</p>
      <EmailChoices />
      <MyData />
      <ThisDevice />
      <div className="mt-8 flex justify-center">
        <UserProfile routing="path" path="/profile" apiKeysProps={{ hide: true }} />
      </div>
    </div>
  );
}
