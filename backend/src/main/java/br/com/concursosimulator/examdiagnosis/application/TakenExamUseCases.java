package br.com.concursosimulator.examdiagnosis.application;

import br.com.concursosimulator.examdiagnosis.application.port.TakenExamPackageReader;
import br.com.concursosimulator.examdiagnosis.application.port.TakenExamStore;
import br.com.concursosimulator.examdiagnosis.domain.CatalogMerge;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Supplier;

/** Importar, listar, ler e excluir provas realizadas da conta. */
public final class TakenExamUseCases {
    public static final int MAX_EXAMS_PER_ACCOUNT = 30;

    private final TakenExamStore store;
    private final TakenExamPackageReader reader;
    private final Clock clock;
    private final Supplier<UUID> ids;

    public TakenExamUseCases(TakenExamStore store, TakenExamPackageReader reader, Clock clock) {
        this(store, reader, clock, UUID::randomUUID);
    }

    public TakenExamUseCases(TakenExamStore store, TakenExamPackageReader reader, Clock clock, Supplier<UUID> ids) {
        this.store = Objects.requireNonNull(store);
        this.reader = Objects.requireNonNull(reader);
        this.clock = Objects.requireNonNull(clock);
        this.ids = Objects.requireNonNull(ids);
    }

    public record ImportResult(ExamSummary summary, boolean replayed) {}

    /**
     * Valida o pacote inteiro e grava numa transação. Corrida pelo mesmo digest ou pela mesma chave (só essas duas
     * constraints) é relida uma vez numa nova transação, depois do rollback.
     */
    public ImportResult importExam(UUID owner, byte[] body) {
        Objects.requireNonNull(owner);
        var pkg = reader.read(body);
        try {
            return importOnce(owner, pkg);
        } catch (TakenExamStore.Collision collision) {
            return importOnce(owner, pkg);
        }
    }

    private ImportResult importOnce(UUID owner, TakenExamPackage pkg) {
        return store.transaction(s -> {
            s.lockOwner(owner);
            var existing = s.byDigest(owner, pkg.digest());
            if (existing.isPresent()) return new ImportResult(existing.get(), true);
            if (s.byKey(owner, pkg.metadata().key()).isPresent())
                throw new TakenExamFailure(TakenExamFailure.Code.EXAM_ALREADY_IMPORTED, List.of());
            if (s.count(owner) >= MAX_EXAMS_PER_ACCOUNT)
                throw new TakenExamFailure(TakenExamFailure.Code.EXAM_QUOTA_EXCEEDED, List.of());
            var merge = CatalogMerge.merge(s.disciplines(owner), s.subjects(owner), pkg.catalog());
            if (!merge.conflicts().isEmpty())
                throw new TakenExamFailure(TakenExamFailure.Code.CATALOG_CONFLICT, merge.conflicts());
            var exam =
                    pkg.toExam(ids.get(), owner, clock.instant().truncatedTo(ChronoUnit.MICROS), number -> ids.get());
            s.addCatalog(owner, merge.newDisciplines(), merge.newSubjects());
            s.add(exam);
            return new ImportResult(s.byDigest(owner, pkg.digest()).orElseThrow(), false);
        });
    }

    public List<ExamSummary> list(UUID owner) {
        return store.list(owner);
    }

    public Optional<ExamReport> report(UUID owner, UUID examId) {
        var summary = store.summary(owner, examId);
        if (summary.isEmpty()) return Optional.empty();
        return store.examEvidence(owner, examId).map(e -> new ExamReport(summary.get(), e.diagnosis()));
    }

    /** Exclusão definitiva; serializada com as importações da conta para a limpeza do catálogo. */
    public boolean delete(UUID owner, UUID examId) {
        return store.transaction(s -> {
            s.lockOwner(owner);
            return s.delete(owner, examId);
        });
    }
}
