import { ClerkFailed, ClerkLoading, SignIn, SignUp } from '@clerk/react';
import Skeleton from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateMessage.jsx';

const pages = {
  'sign-in': { title: 'Sign in', Form: SignIn },
  'sign-up': { title: 'Create an account', Form: SignUp },
};

export default function AuthPage({ mode }) {
  const { title, Form } = pages[mode];

  return (
    <div className="flex justify-center px-4 py-12">
      <title>{`${title} | Movie Ticket Booking`}</title>
      <h1 className="sr-only">{title}</h1>
      <ClerkLoading>
        <div role="status" className="w-full max-w-sm">
          <span className="sr-only">Loading the form</span>
          <Skeleton className="h-96" />
        </div>
      </ClerkLoading>
      <ClerkFailed>
        <ErrorState
          title="Sign-in is unavailable"
          message="The sign-in service could not be reached. Check your connection and any ad blocker, then try again."
          onRetry={() => window.location.reload()}
        />
      </ClerkFailed>
      <Form routing="path" path={`/${mode}`} />
    </div>
  );
}
