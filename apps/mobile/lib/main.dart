import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'core/constants/app_colors.dart';
import 'core/di/injection.dart';
import 'core/router/app_router.dart';
import 'features/auth/bloc/auth_bloc.dart';
import 'features/tree/bloc/family_graph_bloc.dart';
import 'features/chat/bloc/chat_bloc.dart';
import 'features/notifications/bloc/notification_bloc.dart';
import 'features/gamification/bloc/gamification_bloc.dart';
import 'core/version/version_service.dart';
import 'core/version/version_check.dart';
import 'core/version/force_update_screen.dart';
import 'core/deeplink/deep_link_service.dart';
import 'core/notifications/local_notification_service.dart';
import 'core/notifications/push_notification_service.dart';
import 'features/ibadah/ibadah_reminder_sync.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  setupDependencies();
  runApp(const DigsanApp());
}

/// MA-08 — gerbang versi: cek konfigurasi server sebelum aplikasi dipakai.
/// Pembaruan paksa menutup seluruh aplikasi; pengingat lunak tampil sekali
/// per sesi di atas halaman pertama. Kegagalan jaringan tidak mengunci.
class UpdateGate extends StatefulWidget {
  const UpdateGate({super.key, required this.child});

  final Widget child;

  @override
  State<UpdateGate> createState() => _UpdateGateState();
}

class _UpdateGateState extends State<UpdateGate> {
  final _service = VersionService();
  VersionStatus? _status;
  bool _softDismissed = false;

  @override
  void initState() {
    super.initState();
    _service.check().then((status) {
      if (mounted) setState(() => _status = status);
    });
  }

  @override
  Widget build(BuildContext context) {
    final status = _status;
    if (status != null && status.decision == UpdateDecision.forced) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        home: ForceUpdateScreen(status: status),
      );
    }
    return Stack(
      children: [
        widget.child,
        if (status != null && status.decision == UpdateDecision.soft && !_softDismissed)
          Positioned.fill(
            child: Material(
              color: Colors.black54,
              child: ForceUpdateScreen(
                status: status,
                onDismiss: () => setState(() => _softDismissed = true),
              ),
            ),
          ),
      ],
    );
  }
}

class DigsanApp extends StatelessWidget {
  const DigsanApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiBlocProvider(
      providers: [
        BlocProvider(create: (_) => getIt<AuthBloc>()),
        BlocProvider(create: (_) => getIt<FamilyGraphBloc>()),
        BlocProvider(create: (_) => getIt<ChatBloc>()),
        BlocProvider(create: (_) => getIt<NotificationBloc>()),
        BlocProvider(create: (_) => getIt<GamificationBloc>()),
      ],
      child: _AppWithRouter(),
    );
  }
}

class _AppWithRouter extends StatefulWidget {
  @override
  State<_AppWithRouter> createState() => _AppWithRouterState();
}

class _AppWithRouterState extends State<_AppWithRouter> {
  DeepLinkService? _deepLinks;

  @override
  void dispose() {
    _deepLinks?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final authBloc = context.read<AuthBloc>();
    final appRouter = AppRouter(authBloc);

    // MA-07: dengarkan tautan masuk setelah router siap (sekali saja).
    _deepLinks ??= DeepLinkService(appRouter.router)..init();
    // MA-06: notifikasi lokal menavigasi ke rute payload saat disentuh.
    final localNotif = getIt<LocalNotificationService>();
    localNotif.init();
    LocalNotificationService.onTapped ??= (route) => appRouter.router.go(route);
    // MA-05: push notification — dorman sampai Firebase dikonfigurasi.
    final push = getIt<PushNotificationService>();
    push.onTapped ??= (route) => appRouter.router.go(route);
    push.init();
    // IB-09: sinkronkan pengingat ibadah (dijadwalkan lokal, tetap berbunyi
    // luring). Best-effort — belum login pun aman (401 ditelan syncSafe).
    getIt<IbadahReminderSync>().syncSafe();

    return UpdateGate(
      child: _buildMaterialApp(appRouter),
    );
  }

  Widget _buildMaterialApp(AppRouter appRouter) {
    return MaterialApp.router(
      title: 'Digsan',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: AppColors.primary,
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: AppColors.background,
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: AppColors.textPrimary,
          elevation: 0,
          centerTitle: true,
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: const BorderSide(color: AppColors.border),
          ),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            backgroundColor: AppColors.primary,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            padding: const EdgeInsets.symmetric(vertical: 16),
          ),
        ),
      ),
      routerConfig: appRouter.router,
    );
  }
}
