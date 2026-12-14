/// MA-01 — per-environment endpoints, chosen at build time:
///   flutter run                                   → dev (Android emulator → host)
///   staging/other servers: --dart-define=API_URL=https://…/api --dart-define=WS_URL=https://…
///   flutter build appbundle|ipa (release)         → prod, even without defines
class AppEnv {
  static const String name = String.fromEnvironment(
    'APP_ENV',
    defaultValue: bool.fromEnvironment('dart.vm.product') ? 'prod' : 'dev',
  );
  static const bool isProd = name == 'prod';
}

class ApiConstants {
  static const String _origin = AppEnv.isProd ? 'https://api.digsan.id' : 'http://10.0.2.2:4000';

  static const String baseUrl = String.fromEnvironment('API_URL', defaultValue: '$_origin/api');
  static const String wsUrl = String.fromEnvironment('WS_URL', defaultValue: _origin);

  // Auth
  static const String login = '/auth/login';
  static const String register = '/auth/register';
  static const String verifyEmail = '/auth/verify-email';
  static const String forgotPassword = '/auth/forgot-password';
  static const String resetPassword = '/auth/reset-password';
  static const String refreshToken = '/auth/refresh-token';
  static const String logout = '/auth/logout';

  // User
  static const String profile = '/users/me';

  // Trees
  static const String trees = '/trees';

  // Chat
  static const String chatRooms = '/chat/rooms';

  // Gamification
  static const String pointsBalance = '/gamification/points/balance';
  static const String pointsHistory = '/gamification/points/history';
  static const String leaderboard = '/gamification/leaderboard';
  static const String badges = '/gamification/badges';
  static const String myBadges = '/gamification/badges/me';

  // Notifications
  static const String notifications = '/notifications';

  // Admin
  static const String adminDashboard = '/admin/dashboard';
  static const String adminUsers = '/admin/users';
  static const String adminWorkers = '/admin/workers';
  static const String adminSettings = '/admin/settings';
}
