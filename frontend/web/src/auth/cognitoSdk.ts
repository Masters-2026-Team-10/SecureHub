export { Amplify } from "aws-amplify";
export {
  confirmResetPassword,
  confirmSignIn,
  confirmSignUp,
  fetchAuthSession,
  getCurrentUser,
  resendSignUpCode,
  resetPassword,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";
export { cognitoUserPoolsTokenProvider } from "aws-amplify/auth/cognito";
