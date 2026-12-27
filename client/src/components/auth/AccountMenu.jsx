import { Show, UserButton } from '@clerk/react';
import Button from '../ui/Button.jsx';

export default function AccountMenu() {
  return (
    <>
      <Show when="signed-out">
        <Button to="/sign-in">Sign in</Button>
      </Show>
      <Show when="signed-in">
        <UserButton userProfileMode="navigation" userProfileUrl="/profile" />
      </Show>
    </>
  );
}
