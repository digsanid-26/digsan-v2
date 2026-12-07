import 'package:dio/dio.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../data/models/genealogy_model.dart';
import '../../../data/repositories/genealogy_repository.dart';

// ─── Events ──────────────────────────────────────────────────

abstract class FamilyGraphEvent extends Equatable {
  const FamilyGraphEvent();
  @override
  List<Object?> get props => [];
}

class FamilyGraphLoadRequested extends FamilyGraphEvent {
  const FamilyGraphLoadRequested();
}

class FamilyGraphRelativeAdded extends FamilyGraphEvent {
  final AddRelativeRequest request;
  const FamilyGraphRelativeAdded(this.request);
  @override
  List<Object?> get props => [request];
}

class FamilyGraphRelationRetracted extends FamilyGraphEvent {
  final String kind;
  final String id;
  const FamilyGraphRelationRetracted(this.kind, this.id);
  @override
  List<Object?> get props => [kind, id];
}

class FamilyGraphPersonDeleted extends FamilyGraphEvent {
  final String personId;
  const FamilyGraphPersonDeleted(this.personId);
  @override
  List<Object?> get props => [personId];
}

class FamilyGraphPersonInvited extends FamilyGraphEvent {
  final InvitePersonRequest request;
  const FamilyGraphPersonInvited(this.request);
  @override
  List<Object?> get props => [request];
}

class FamilyGraphInviteAccepted extends FamilyGraphEvent {
  final String token;
  const FamilyGraphInviteAccepted(this.token);
  @override
  List<Object?> get props => [token];
}

class FamilyGraphEarlyAccessCreated extends FamilyGraphEvent {
  final EarlyAccessRequest request;
  const FamilyGraphEarlyAccessCreated(this.request);
  @override
  List<Object?> get props => [request];
}

class FamilyGraphRelationDecided extends FamilyGraphEvent {
  final String kind;
  final String id;
  final bool approve;
  const FamilyGraphRelationDecided(this.kind, this.id, {required this.approve});
  @override
  List<Object?> get props => [kind, id, approve];
}

// ─── States ──────────────────────────────────────────────────

abstract class FamilyGraphState extends Equatable {
  const FamilyGraphState();
  @override
  List<Object?> get props => [];
}

class FamilyGraphInitial extends FamilyGraphState {}

class FamilyGraphLoading extends FamilyGraphState {}

class FamilyGraphLoaded extends FamilyGraphState {
  final GraphEditor editor;
  final List<PendingRelation> pending;
  final List<PersonInvite> invites;

  /// A write is running (the graph stays on screen).
  final bool busy;

  /// One-shot feedback after a write; `isError` tells success from failure.
  final String? message;
  final bool isError;

  /// Bumped with every message so the same text shown twice still notifies.
  final int seq;

  const FamilyGraphLoaded({
    required this.editor,
    this.pending = const [],
    this.invites = const [],
    this.busy = false,
    this.message,
    this.isError = false,
    this.seq = 0,
  });

  FamilyGraphLoaded copyWith({GraphEditor? editor, List<PendingRelation>? pending, List<PersonInvite>? invites, bool? busy, String? message, bool isError = false}) =>
      FamilyGraphLoaded(
        editor: editor ?? this.editor,
        pending: pending ?? this.pending,
        invites: invites ?? this.invites,
        busy: busy ?? this.busy,
        message: message,
        isError: isError,
        seq: message != null ? seq + 1 : seq,
      );

  @override
  List<Object?> get props => [editor, pending, invites, busy, message, isError, seq];
}

class FamilyGraphError extends FamilyGraphState {
  final String message;
  const FamilyGraphError(this.message);
  @override
  List<Object?> get props => [message];
}

// ─── Bloc ────────────────────────────────────────────────────

/// F3-04 — "Silsilah Saya" on mobile, read from and written to the genealogy
/// graph (`/genealogy/me/editor`, F3-08a) instead of the legacy member list.
class FamilyGraphBloc extends Bloc<FamilyGraphEvent, FamilyGraphState> {
  final GenealogyRepository _repository;

  FamilyGraphBloc(this._repository) : super(FamilyGraphInitial()) {
    on<FamilyGraphLoadRequested>(_onLoad);
    on<FamilyGraphRelativeAdded>((e, emit) => _write(emit, () async {
          final r = await _repository.addRelative(e.request);
          return r.warnings.isEmpty ? 'Anggota keluarga ditambahkan' : 'Ditambahkan. Perhatian: ${r.warnings.join('; ')}';
        }, 'Gagal menambah anggota keluarga'));
    on<FamilyGraphRelationRetracted>((e, emit) => _write(emit, () async {
          await _repository.retractRelation(e.kind, e.id);
          return 'Hubungan dicabut';
        }, 'Gagal mencabut hubungan'));
    on<FamilyGraphPersonDeleted>((e, emit) => _write(emit, () async {
          await _repository.deletePerson(e.personId);
          return 'Orang dihapus dari silsilah';
        }, 'Gagal menghapus orang'));
    on<FamilyGraphPersonInvited>((e, emit) => _write(emit, () async {
          await _repository.invitePerson(e.request);
          return 'Undangan terkirim';
        }, 'Gagal mengirim undangan'));
    on<FamilyGraphInviteAccepted>((e, emit) => _write(emit, () async {
          final result = await _repository.acceptInvite(e.token);
          return result.message;
        }, 'Gagal menerima undangan'));
    on<FamilyGraphEarlyAccessCreated>((e, emit) => _write(emit, () async {
          await _repository.createEarlyAccess(e.request);
          return 'Akun early access dibuat';
        }, 'Gagal membuat early access'));
    on<FamilyGraphRelationDecided>((e, emit) => _write(emit, () async {
          await _repository.decideRelation(e.kind, e.id, approve: e.approve);
          return e.approve ? 'Hubungan dikonfirmasi' : 'Hubungan ditolak';
        }, 'Gagal menyimpan keputusan'));
  }

  static String errorText(Object e, String fallback) {
    if (e is DioException) {
      final m = e.response?.data is Map ? e.response!.data['message'] : null;
      if (m is List) return m.join(', ');
      if (m != null) return m.toString();
    }
    return fallback;
  }

  Future<(GraphEditor, List<PendingRelation>, List<PersonInvite>)> _fetch() async {
    final editor = await _repository.getEditor();
    // Confirmations are secondary: never fail the whole screen on them.
    var pending = const <PendingRelation>[];
    var invites = const <PersonInvite>[];
    try {
      pending = await _repository.pendingRelations();
    } catch (_) {}
    try {
      invites = await _repository.myInvites();
    } catch (_) {}
    return (editor, pending, invites);
  }

  Future<void> _onLoad(FamilyGraphLoadRequested event, Emitter<FamilyGraphState> emit) async {
    final current = state;
    if (current is FamilyGraphLoaded) {
      emit(current.copyWith(busy: true));
    } else {
      emit(FamilyGraphLoading());
    }
    try {
      final (editor, pending, invites) = await _fetch();
      emit(FamilyGraphLoaded(editor: editor, pending: pending, invites: invites, seq: current is FamilyGraphLoaded ? current.seq : 0));
    } catch (e) {
      if (current is FamilyGraphLoaded) {
        emit(current.copyWith(busy: false, message: errorText(e, 'Gagal memuat silsilah'), isError: true));
      } else {
        emit(FamilyGraphError(errorText(e, 'Gagal memuat silsilah')));
      }
    }
  }

  Future<void> _write(Emitter<FamilyGraphState> emit, Future<String> Function() run, String fallback) async {
    final current = state;
    if (current is! FamilyGraphLoaded) return;
    emit(current.copyWith(busy: true));
    try {
      final message = await run();
      final (editor, pending, invites) = await _fetch();
      emit(current.copyWith(editor: editor, pending: pending, invites: invites, busy: false, message: message));
    } catch (e) {
      emit(current.copyWith(busy: false, message: errorText(e, fallback), isError: true));
    }
  }
}
