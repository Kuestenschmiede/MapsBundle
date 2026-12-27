<?php

namespace Contao {
    class Frontend
    {
        protected function import($class, $alias = null)
        {
        }
    }

    class Database
    {
        public static $instance;

        public static function getInstance($connectionParams = [])
        {
            return self::$instance;
        }
    }
}

namespace con4gis\MapsBundle\Resources\contao\models {
    class C4gMapsModel
    {
        public static $layer;

        public static function findById($id)
        {
            return self::$layer;
        }
    }

    class C4gMapTablesModel
    {
        public static $config;

        public static function findByPk($id)
        {
            return self::$config;
        }
    }
}

namespace {
    require getcwd() . '/vendor/autoload.php';
    require dirname(__DIR__, 3) . '/src/Classes/Services/LayerContentDataService.php';
    require dirname(__DIR__, 3) . '/src/Controller/LayerController.php';

    use con4gis\MapsBundle\Classes\Services\LayerContentDataService;
    use con4gis\MapsBundle\Controller\LayerController;
    use con4gis\MapsBundle\Resources\contao\models\C4gMapTablesModel;
    use con4gis\MapsBundle\Resources\contao\models\C4gMapsModel;
    use Contao\Database;
    use Symfony\Component\DependencyInjection\ContainerBuilder;
    use Symfony\Component\HttpFoundation\Request;

    function checkMapsExtent(bool $condition, string $message): void
    {
        if (!$condition) {
            throw new \RuntimeException($message);
        }
    }

    function expectInvalidMapsExtent(string $extent): void
    {
        try {
            LayerContentDataService::parseExtent($extent);
        } catch (\InvalidArgumentException $exception) {
            return;
        }

        throw new \RuntimeException('Invalid map extent was accepted: ' . $extent);
    }

    class MapsExtentTestDatabase
    {
        public $statements = [];

        public function prepare($query)
        {
            $statement = new MapsExtentTestStatement($query);
            $this->statements[] = $statement;

            return $statement;
        }
    }

    class MapsExtentTestStatement
    {
        public $query;
        public $parameters;

        public function __construct($query)
        {
            $this->query = $query;
        }

        public function execute(...$parameters)
        {
            $this->parameters = $parameters;

            return $this;
        }

        public function fetchAllAssoc()
        {
            return [];
        }
    }

    function setMapsExtentConfig(bool $hasCoordinateColumns): void
    {
        C4gMapsModel::$layer = (object) [
            'location_type' => 'table',
            'tab_source' => 1,
            'tab_whereclause' => '',
            'tabJoinclause' => '',
            'tab_pid' => null,
        ];
        C4gMapTablesModel::$config = (object) [
            'geox' => $hasCoordinateColumns ? 'longitude' : null,
            'geoy' => $hasCoordinateColumns ? 'latitude' : null,
            'geolocation' => 'coordinates',
            'locstyle' => null,
            'label' => null,
            'tooltip' => null,
            'popup' => null,
            'popupSelection' => null,
            'customDB' => null,
            'tableSource' => 'tl_locations',
        ];
    }

    checkMapsExtent(
        ['8.0', '53.0', '8.5', '53.5'] === LayerContentDataService::parseExtent('8.0,53.0;8.5,53.5'),
        'The valid extent should preserve its coordinate strings and order.'
    );
    checkMapsExtent(
        ['-8.0', '+5.3e1', '8.5', '5.35E1'] === LayerContentDataService::parseExtent('-8.0,+5.3e1;8.5,5.35E1'),
        'Signed decimal and exponent coordinates should be accepted.'
    );

    foreach ([
        '8.0,53.0;8.5,53.5 UNION SELECT 1',
        '8.0,53.0,1;8.5,53.5',
        '8.0,53.0;8.5',
        '8.0,INF;8.5,53.5',
        '8.0,1e9999;8.5,53.5',
        ' 8.0,53.0;8.5,53.5',
    ] as $invalidExtent) {
        expectInvalidMapsExtent($invalidExtent);
    }

    $serviceReflection = new \ReflectionClass(LayerContentDataService::class);
    $service = $serviceReflection->newInstanceWithoutConstructor();
    $getLayerData = $serviceReflection->getMethod('getLayerData');
    $getLayerData->setAccessible(true);

    Database::$instance = new MapsExtentTestDatabase();
    setMapsExtentConfig(true);
    $getLayerData->invoke($service, 1, '8.0,53.0;8.5,53.5');
    $coordinateStatement = Database::$instance->statements[0];
    checkMapsExtent(
        [8.0, 8.5, 53.0, 53.5] === $coordinateStatement->parameters,
        'Bounding-box coordinates should be sent as four bound numeric parameters.'
    );
    checkMapsExtent(
        false === strpos($coordinateStatement->query, '8.0')
            && false !== strpos($coordinateStatement->query, 'longitude>?')
            && false !== strpos($coordinateStatement->query, 'latitude<?'),
        'Bounding-box coordinates must not be interpolated into the SQL query.'
    );

    Database::$instance = new MapsExtentTestDatabase();
    setMapsExtentConfig(false);
    $getLayerData->invoke($service, 1, '8.0,53.0;8.5,53.5');
    $geolocationStatement = Database::$instance->statements[0];
    checkMapsExtent(
        [] === $geolocationStatement->parameters
            && false === strpos($geolocationStatement->query, ' WHERE '),
        'Layers without separate coordinate columns should remain unfiltered and execute without parameters.'
    );

    $controller = (new \ReflectionClass(LayerController::class))->newInstanceWithoutConstructor();
    $controllerReflection = new \ReflectionClass(LayerController::class);
    $statementCount = count(Database::$instance->statements);
    $response = $controller->layerContentDataAction(
        Request::create('/con4gis/layerContentDataService/1/8.0,53.0;8.5,53.5%20UNION%20SELECT%201'),
        1,
        '8.0,53.0;8.5,53.5 UNION SELECT 1'
    );
    checkMapsExtent(400 === $response->getStatusCode(), 'Invalid extents should receive an HTTP 400 response.');
    checkMapsExtent(
        $statementCount === count(Database::$instance->statements),
        'Invalid extents must be rejected before another database query is prepared.'
    );

    $eventDispatcher = new class {
        public $events = [];

        public function dispatch($event, $eventName = null)
        {
            $this->events[] = [$event, $eventName];

            return $event;
        }
    };
    $container = new ContainerBuilder();
    $container->set('contao.framework', new class {
        public function initialize()
        {
        }
    });
    $container->set('event_dispatcher', $eventDispatcher);
    $controller->setContainer($container);
    $serviceProperty = $controllerReflection->getProperty('layerContentDataService');
    $serviceProperty->setAccessible(true);
    $serviceProperty->setValue($controller, new class {
        public function generate($layerId, $extent)
        {
            return [];
        }
    });

    $response = $controller->layerContentDataAction(
        Request::create('/con4gis/layerContentDataService/1/8.0,53.0;8.5,53.5'),
        1,
        '8.0,53.0;8.5,53.5'
    );
    $event = $eventDispatcher->events[0][0];
    checkMapsExtent(200 === $response->getStatusCode(), 'A valid extent should continue through the controller.');
    checkMapsExtent(
        ['8.0', '8.5', '53.0', '53.5'] === $event->getExtent(),
        'Valid extents should preserve event order and string values.'
    );

    fwrite(STDOUT, "All con4gis map extent security checks passed.\n");
}