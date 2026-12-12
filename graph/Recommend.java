import com.fasterxml.jackson.databind.ObjectMapper;
import org.neo4j.dbms.api.DatabaseManagementServiceBuilder;
import org.neo4j.configuration.GraphDatabaseSettings;
import org.neo4j.io.ByteUnit;
import java.nio.file.*;
import java.util.Map;

// One isolated, disposable graph per run. No credentials or network listeners.
public class Recommend {
    public static void main(String[] args) throws Exception {
        var directory = Path.of(args[0]);
        var json = new ObjectMapper();
        var inputs = json.readValue(directory.resolve("inputs.json").toFile(), Object[].class);
        var dbms = new DatabaseManagementServiceBuilder(directory.resolve("database"))
            .setConfig(GraphDatabaseSettings.pagecache_memory, ByteUnit.mebiBytes(32))
            .build();
        try {
            var graph = dbms.database(GraphDatabaseSettings.DEFAULT_DATABASE_NAME);
            try (var tx = graph.beginTx()) {
                tx.execute(Files.readString(Path.of("graph/load.cypher")), Map.of("inputs", inputs)).close();
                tx.commit();
            }
            try (var tx = graph.beginTx();
                 var result = tx.execute(Files.readString(Path.of("graph/recommend.cypher")))) {
                json.writeValue(directory.resolve("results.json").toFile(), result.stream().toList());
            }
        } finally {
            dbms.shutdown();
        }
    }
}
