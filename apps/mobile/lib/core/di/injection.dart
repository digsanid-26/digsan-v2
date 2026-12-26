import 'package:get_it/get_it.dart';
import '../network/api_client.dart';
import '../notifications/local_notification_service.dart';
import '../notifications/push_notification_service.dart';
import '../network/socket_service.dart';
import '../../data/repositories/auth_repository.dart';
import '../../data/repositories/genealogy_repository.dart';
import '../../data/repositories/chat_repository.dart';
import '../../data/repositories/notification_repository.dart';
import '../../data/repositories/gamification_repository.dart';
import '../../data/repositories/job_repository.dart';
import '../../features/auth/bloc/auth_bloc.dart';
import '../../features/tree/bloc/family_graph_bloc.dart';
import '../../features/chat/bloc/chat_bloc.dart';
import '../../features/notifications/bloc/notification_bloc.dart';
import '../../features/gamification/bloc/gamification_bloc.dart';
import '../../features/ibadah/ibadah_reminder_sync.dart';
import '../../data/repositories/market_repository.dart';
import '../../data/repositories/ibadah_repository.dart';
import '../../data/repositories/burial_repository.dart';

final getIt = GetIt.instance;

void setupDependencies() {
  // Core
  getIt.registerLazySingleton<ApiClient>(() => ApiClient());
  getIt.registerLazySingleton<SocketService>(
    () => SocketService(getIt<ApiClient>()),
  );

  getIt.registerLazySingleton<LocalNotificationService>(() => LocalNotificationService());
  getIt.registerLazySingleton<PushNotificationService>(() => PushNotificationService(getIt<ApiClient>()));
  getIt.registerLazySingleton<IbadahReminderSync>(
    () => IbadahReminderSync(getIt<ApiClient>(), getIt<LocalNotificationService>()),
  );

  // Repositories
  getIt.registerLazySingleton<AuthRepository>(
    () => AuthRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<GenealogyRepository>(
    () => GenealogyRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<ChatRepository>(
    () => ChatRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<NotificationRepository>(
    () => NotificationRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<GamificationRepository>(
    () => GamificationRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<JobRepository>(
    () => JobRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<MarketRepository>(
    () => MarketRepository(getIt<ApiClient>()),
  );
  getIt.registerLazySingleton<IbadahRepository>(() => IbadahRepository(getIt<ApiClient>()));
  getIt.registerLazySingleton<BurialRepository>(() => BurialRepository(getIt<ApiClient>()));

  // BLoCs
  getIt.registerFactory<AuthBloc>(
    () => AuthBloc(getIt<AuthRepository>()),
  );
  getIt.registerFactory<FamilyGraphBloc>(
    () => FamilyGraphBloc(getIt<GenealogyRepository>()),
  );
  getIt.registerFactory<ChatBloc>(
    () => ChatBloc(getIt<ChatRepository>()),
  );
  getIt.registerFactory<NotificationBloc>(
    () => NotificationBloc(getIt<NotificationRepository>()),
  );
  getIt.registerFactory<GamificationBloc>(
    () => GamificationBloc(getIt<GamificationRepository>()),
  );
}
