package br.com.concursosimulator.examdiagnosis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/**
 * O componente {@code TakenExamPackage} do {@code openapi.yaml} e o JSON Schema da skill descrevem o mesmo pacote
 * (D11): depois de resolver as referências ({@code #/components/schemas/…} e {@code #/$defs/…}) e remover só as
 * anotações ({@code title}, {@code description}, {@code $schema}, {@code $id}, {@code $defs}), as árvores são iguais:
 * campos, obrigatórios, tipos, enums, padrões e limites.
 */
class TakenExamPackageContractTests {
    static final Path OPENAPI = Path.of("openapi.yaml");
    static final Path SKILL_SCHEMA =
            Path.of("..", "skills", "taken-exam-extraction", "references", "taken-exam-package.v1.schema.json");
    static final Set<String> ANNOTATIONS = Set.of("title", "description", "$schema", "$id", "$defs");

    @Test
    void openApiComponentIsEquivalentToTheSkillJsonSchema() throws Exception {
        assertThat(openApi()).isEqualTo(skill());
    }

    @Test
    void comparisonDetectsAChangedLimitEnumOrRequiredField() throws Exception {
        var skill = skill();
        var exam = map(map(skill.get("properties")).get("exam"));
        var title = map(map(exam.get("properties")).get("title"));
        title.put("maxLength", 201);
        assertThat(openApi()).isNotEqualTo(skill);
        title.put("maxLength", 200);
        list(exam.get("required")).remove("role");
        assertThat(openApi()).isNotEqualTo(skill);
        assertThatThrownBy(() ->
                        resolve(Map.of("$ref", "#/components/schemas/Missing"), Map.of(), "#/components/schemas/"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void annotationsAreOnlyIgnoredAsKeywordsNotAsPropertyNames() throws Exception {
        // "title" é anotação como palavra-chave, mas aqui é um campo da prova e precisa ser comparado.
        var exam = map(map(openApi().get("properties")).get("exam"));
        assertThat(map(exam.get("properties"))).containsKeys("title", "key");
        var image = map(map(map(openApi().get("properties")).get("images")).get("items"));
        assertThat(map(image.get("properties"))).containsKeys("page", "sha256", "mediaType", "base64");
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> openApi() throws Exception {
        Map<String, Object> api = new Yaml().load(Files.readString(OPENAPI));
        var schemas = (Map<String, Object>) ((Map<String, Object>) api.get("components")).get("schemas");
        return map(resolve(schemas.get("TakenExamPackage"), schemas, "#/components/schemas/"));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> skill() throws Exception {
        // JSON é YAML válido: os dois lados são lidos pelo mesmo carregador e os números têm o mesmo tipo.
        Map<String, Object> schema = new Yaml().load(Files.readString(SKILL_SCHEMA));
        return map(resolve(schema, (Map<String, Object>) schema.get("$defs"), "#/$defs/"));
    }

    /** Copia a árvore resolvendo {@code $ref} locais e removendo anotações nas posições de palavra-chave. */
    static Object resolve(Object node, Map<String, Object> definitions, String prefix) {
        if (node instanceof Map<?, ?> schema) {
            var ref = schema.get("$ref");
            if (ref != null) {
                if (schema.size() != 1 || !ref.toString().startsWith(prefix))
                    throw new IllegalStateException("Referência não suportada: " + ref);
                var target = definitions.get(ref.toString().substring(prefix.length()));
                if (target == null) throw new IllegalStateException("Referência inexistente: " + ref);
                return resolve(target, definitions, prefix);
            }
            var copy = new TreeMap<String, Object>();
            for (var entry : schema.entrySet()) {
                var key = entry.getKey().toString();
                if (ANNOTATIONS.contains(key)) continue;
                if (key.equals("properties")) {
                    var properties = new TreeMap<String, Object>();
                    map(entry.getValue())
                            .forEach((name, property) -> properties.put(name, resolve(property, definitions, prefix)));
                    copy.put(key, properties);
                } else if (key.equals("required")) {
                    // A ordem dos obrigatórios não tem significado no JSON Schema.
                    copy.put(
                            key,
                            new ArrayList<>(new TreeSet<>(list(entry.getValue()).stream()
                                    .map(Object::toString)
                                    .toList())));
                } else copy.put(key, resolve(entry.getValue(), definitions, prefix));
            }
            return copy;
        }
        if (node instanceof List<?> items)
            return new ArrayList<>(
                    items.stream().map(i -> resolve(i, definitions, prefix)).toList());
        return node;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    @SuppressWarnings("unchecked")
    static List<Object> list(Object value) {
        return (List<Object>) value;
    }
}
