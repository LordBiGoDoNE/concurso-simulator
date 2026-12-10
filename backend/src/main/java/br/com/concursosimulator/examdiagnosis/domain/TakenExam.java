package br.com.concursosimulator.examdiagnosis.domain;

import java.time.Instant;
import java.util.*;

/**
 * Raiz da prova realizada importada por uma conta (D3). Imutável: correção de gabarito é exclusão e nova
 * importação. As fotos das páginas só acompanham a raiz na importação; leituras usam projeções da aplicação.
 */
public final class TakenExam {
    public static final int MAX_QUESTIONS = 200, MAX_IMAGES = 120, MAX_IMAGE_BYTES_TOTAL = 8 * 1024 * 1024;

    private final UUID id;
    private final UUID owner;
    private final ExamMetadata metadata;
    private final PackageDigest digest;
    private final Instant importedAt;
    private final ExamCatalog catalog;
    private final List<ExamQuestion> questions;
    private final List<PagePhoto> photos;

    private TakenExam(
            UUID id,
            UUID owner,
            ExamMetadata metadata,
            PackageDigest digest,
            Instant importedAt,
            ExamCatalog catalog,
            List<ExamQuestion> questions,
            List<PagePhoto> photos) {
        this.id = Objects.requireNonNull(id);
        this.owner = Objects.requireNonNull(owner);
        this.metadata = Objects.requireNonNull(metadata);
        this.digest = Objects.requireNonNull(digest);
        this.importedAt = Objects.requireNonNull(importedAt);
        this.catalog = Objects.requireNonNull(catalog);
        this.questions = questions.stream()
                .sorted(Comparator.comparingInt(ExamQuestion::number))
                .toList();
        this.photos =
                photos.stream().sorted(Comparator.comparingInt(PagePhoto::page)).toList();
    }

    public static TakenExam create(
            UUID id,
            UUID owner,
            ExamMetadata metadata,
            PackageDigest digest,
            Instant importedAt,
            ExamCatalog catalog,
            List<ExamQuestion> questions,
            List<PagePhoto> photos) {
        if (questions.isEmpty() || questions.size() > MAX_QUESTIONS)
            throw new IllegalArgumentException("Quantidade de questões inválida");
        if (catalog.disciplines().isEmpty() || catalog.disciplines().size() > ExamCatalog.MAX_DISCIPLINES)
            throw new IllegalArgumentException("Quantidade de disciplinas inválida");
        if (catalog.subjects().isEmpty() || catalog.subjects().size() > ExamCatalog.MAX_SUBJECTS)
            throw new IllegalArgumentException("Quantidade de assuntos inválida");
        var numbers = new HashSet<Integer>();
        var questionIds = new HashSet<UUID>();
        var usedSubjects = new HashSet<String>();
        var usedPages = new HashSet<Integer>();
        for (var q : questions) {
            if (!numbers.add(q.number())) throw new IllegalArgumentException("Número repetido: " + q.number());
            if (!questionIds.add(q.id())) throw new IllegalArgumentException("Identificador de questão repetido");
            if (catalog.subject(q.subjectKey()).isEmpty())
                throw new IllegalArgumentException("Assunto não declarado: " + q.subjectKey());
            usedSubjects.add(q.subjectKey());
            usedPages.addAll(q.sourcePages());
        }
        for (var s : catalog.subjects())
            if (!usedSubjects.contains(s.key())) throw new IllegalArgumentException("Assunto sem questão: " + s.key());
        var usedDisciplines = new HashSet<String>();
        catalog.subjects().forEach(s -> usedDisciplines.add(s.disciplineKey()));
        for (var d : catalog.disciplines())
            if (!usedDisciplines.contains(d.key()))
                throw new IllegalArgumentException("Disciplina sem assunto: " + d.key());
        if (photos.size() > MAX_IMAGES) throw new IllegalArgumentException("Fotos demais");
        var shas = new HashSet<String>();
        var byPage = new HashMap<Integer, SourcePhoto>();
        long total = 0;
        for (var photo : photos) {
            if (!shas.add(photo.image().sha256())) throw new IllegalArgumentException("Foto repetida");
            if (byPage.put(photo.page(), photo.source()) != null)
                throw new IllegalArgumentException("Página com mais de uma foto");
            if (!usedPages.contains(photo.page())) throw new IllegalArgumentException("Foto de página sem questão");
            total += photo.image().size();
        }
        if (total > MAX_IMAGE_BYTES_TOTAL) throw new IllegalArgumentException("Fotos excedem o total permitido");
        // Cada questão se liga exatamente às fotos das suas páginas de origem que vieram no pacote.
        for (var q : questions) {
            var expected = q.sourcePages().stream()
                    .map(byPage::get)
                    .filter(Objects::nonNull)
                    .toList();
            if (!q.photos().equals(expected))
                throw new IllegalArgumentException("Fotos da questão não correspondem às suas páginas: " + q.number());
        }
        return new TakenExam(id, owner, metadata, digest, importedAt, catalog, questions, photos);
    }

    public UUID id() {
        return id;
    }

    public UUID owner() {
        return owner;
    }

    public ExamMetadata metadata() {
        return metadata;
    }

    public PackageDigest digest() {
        return digest;
    }

    public Instant importedAt() {
        return importedAt;
    }

    public ExamCatalog catalog() {
        return catalog;
    }

    public List<ExamQuestion> questions() {
        return questions;
    }

    /** Fotos das páginas, em ordem de página. */
    public List<PagePhoto> photos() {
        return photos;
    }

    /** Resultado da prova pelo diagnóstico (sem novas tentativas: elas não mudam a prova). */
    public ExamDiagnosis diagnosis() {
        return ExamDiagnosis.calculate(
                catalog,
                questions.stream()
                        .map(q -> new ExamDiagnosis.Evidence(
                                id,
                                q.subjectKey(),
                                q.outcome(),
                                NotebookStatus.of(q.outcome(), List.of()),
                                q.markedIncludesKey().orElse(false)))
                        .toList());
    }
}
